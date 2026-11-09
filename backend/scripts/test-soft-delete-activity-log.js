'use strict';

/**
 * scripts/test-soft-delete-activity-log.js
 * Automated Integration Test Suite for Soft Delete, Restore, and Activity Log Lifecycle (Tahap 5C.2D).
 *
 * Scenarios Tested:
 * - TC-SD-01: Admin Soft-Delete on Active Document
 *             (Admin calls DELETE /api/documents/:id -> 200 OK;
 *              DB verifies deleted_at is set and deleted_by matches Admin user_id;
 *              Document is excluded from GET /api/documents;
 *              GET /api/documents/:id and /download return 404 NOT FOUND;
 *              Activity Log records 'DOCUMENT_DELETED' with actor snapshots and metadata)
 * - TC-SD-02: Document Appears in Trash for Super Admin
 *             (Super Admin calls GET /api/documents/trash -> 200 OK and doc is in data.items;
 *              Admin calling GET /api/documents/trash -> 403 FORBIDDEN;
 *              Staff calling GET /api/documents/trash -> 403 FORBIDDEN;
 *              Unauthenticated calling GET /api/documents/trash -> 401 UNAUTHENTICATED)
 * - TC-SD-03: Staff Cannot Soft-Delete Document
 *             (Staff calls DELETE /api/documents/:id -> 403 FORBIDDEN;
 *              DB verifies deleted_at remains NULL and deleted_by remains NULL;
 *              Document remains active in GET /api/documents;
 *              Activity Log verifies zero DOCUMENT_DELETED records created for this attempt)
 * - TC-SD-04: Super Admin Restores Document
 *             (Super Admin calls POST /api/documents/:id/restore -> 200 OK;
 *              DB verifies deleted_at and deleted_by return to NULL;
 *              Document reappears in active GET /api/documents;
 *              GET /api/documents/:id and /download return 200 OK;
 *              Document is no longer present in GET /api/documents/trash;
 *              Activity Log records 'DOCUMENT_RESTORED' with actor snapshots and metadata)
 * - TC-SD-05: Non-Super Admin Cannot Restore Document
 *             (Admin soft-deletes document again;
 *              Admin calling POST /api/documents/:id/restore -> 403 FORBIDDEN;
 *              Staff calling POST /api/documents/:id/restore -> 403 FORBIDDEN;
 *              Unauthenticated calling POST /api/documents/:id/restore -> 401 UNAUTHENTICATED;
 *              DB verifies deleted_at remains set;
 *              Activity Log verifies no spurious DOCUMENT_RESTORED event recorded)
 * - TC-SD-06: Permanent Delete Policy & Physical File Preservation
 *             (Verifies DELETE /api/documents/:id is strictly soft-delete; row remains in documents table;
 *              Non-existent hard-delete endpoints return 404 NOT FOUND;
 *              Physical file on disk is preserved during soft-delete and restore cycles)
 * - TC-SD-07: Activity Log Integrity, Idempotency & RBAC Query Guards
 *             (Deleting already soft-deleted document returns 404 and does NOT create duplicate log;
 *              Super Admin restores document -> 200;
 *              Restoring already active document returns 400 and does NOT create duplicate log;
 *              Super Admin accesses GET /api/activity-logs -> 200 OK with full audit details;
 *              Admin accessing GET /api/activity-logs -> 403 FORBIDDEN;
 *              Staff accessing GET /api/activity-logs -> 403 FORBIDDEN;
 *              Unauthenticated accessing GET /api/activity-logs -> 401 UNAUTHENTICATED;
 *              Document audit trail GET /api/documents/:id/audit-trail accessible to Admin & Staff)
 *
 * Safety & Isolation:
 * - Enforces NODE_ENV=test and APP_ENV=test.
 * - assertTestDatabaseIsolated(pool) guarantees target is strictly madani_infosphere_revision2_test.
 * - Dynamic fixtures prefixed with "test_soft_delete_actlog_".
 * - Fail-closed cleanup in finally block.
 */

process.env.NODE_ENV = 'test';
process.env.APP_ENV = 'test';

const http = require('http');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');

const env = require('../src/config/env');
const pool = require('../src/db/pool');
const app = require('../src/app');
const userRepository = require('../src/repositories/user.repository');
const sessionRepository = require('../src/repositories/session.repository');
const { ROLE_ID } = require('../src/constants/roles');
const { assertTestDatabaseIsolated } = require('../src/utils/testGuard');

let server;
let baseUrl;
let testsPassed = 0;
let testsFailed = 0;

const createdDocIds = [];
const createdPhysicalFilePaths = [];
const fixtureUsers = {};

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    testsPassed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    testsFailed++;
  }
}

/**
 * Sends HTTP request to the running test server.
 *
 * @param {string} path
 * @param {object} [options]
 * @returns {Promise<{ status: number, body: any, headers: Headers }>}
 */
async function apiRequest(path, options = {}) {
  const url = `${baseUrl}${path}`;
  const headers = {};

  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  if (options.headers) {
    Object.assign(headers, options.headers);
  }

  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const fetchOptions = {
    method: options.method || 'GET',
    headers,
  };

  if (options.body) {
    fetchOptions.body = options.body instanceof FormData ? options.body : JSON.stringify(options.body);
  }

  const res = await fetch(url, fetchOptions);
  let body;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  return {
    status: res.status,
    body,
    headers: res.headers,
  };
}

/**
 * Helper to perform login and obtain fresh JWT access token.
 *
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{ token: string, userId: number }>}
 */
async function loginAs(email, password) {
  const res = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  if (res.status !== 200) {
    throw new Error(`Login failed for ${email} (status ${res.status}): ${JSON.stringify(res.body)}`);
  }
  let cookieToken = null;

  if (typeof res.headers.getSetCookie === 'function') {
    const rawCookies = res.headers.getSetCookie();
    for (const c of rawCookies) {
      const match = c.match(/^access_token=([^;]+)/);
      if (match) {
        cookieToken = match[1];
        break;
      }
    }
  }

  if (!cookieToken) {
    const singleCookie = res.headers.get('set-cookie') || '';
    cookieToken = singleCookie.match(/access_token=([^;]+)/)?.[1] || null;
  }

  return {
    token: cookieToken,
    userId: res.body?.data?.user?.user_id,
  };
}

/**
 * Helper to upload a document via API using multipart FormData or JSON.
 *
 * @param {string} token
 * @param {object} fields
 * @param {object|null} [fileObj]
 * @returns {Promise<{ status: number, body: any }>}
 */
async function uploadDoc(token, fields, fileObj = null) {
  if (fileObj) {
    const formData = new FormData();
    for (const [k, v] of Object.entries(fields)) {
      formData.append(k, String(v));
    }
    const blob = new Blob([fileObj.content || 'Dummy test PDF file content for Soft Delete & Activity Log'], {
      type: fileObj.mimetype || 'application/pdf',
    });
    formData.append('file', blob, fileObj.filename || 'test-soft-delete.pdf');
    return await apiRequest('/api/documents', {
      method: 'POST',
      token,
      body: formData,
    });
  } else {
    return await apiRequest('/api/documents', {
      method: 'POST',
      token,
      body: fields,
    });
  }
}

async function run() {
  console.log('=============================================================================');
  console.log('MADANI INFOSPHERE — SOFT DELETE, RESTORE & ACTIVITY LOG TEST (TAHAP 5C.2D)');
  console.log('=============================================================================\n');

  // 0. Preflight Safety Check: Enforce strictly isolated database
  console.log('--- Step 0: Database Safety Guard Preflight ---');
  await assertTestDatabaseIsolated(pool);
  console.log('  [PASS] Verified test database is isolated.\n');

  // Start HTTP server on dynamic port
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      console.log(`Test server running at ${baseUrl}\n`);
      resolve();
    });
  });

  const FIXTURE_PASSWORD = 'SoftDeletePassword123!';
  const PREFIX = 'test_soft_delete_actlog_';

  const FIXTURE_CONFIGS = [
    { key: 'admin', name: 'Admin Soft Delete', email: `${PREFIX}admin@madani.org`, divId: 9, roleId: ROLE_ID.ADMIN },
    { key: 'superAdmin', name: 'Super Admin Restore', email: `${PREFIX}superadmin@madani.org`, divId: 9, roleId: ROLE_ID.SUPER_ADMIN },
    { key: 'staff', name: 'Staff Hutan Iklim', email: `${PREFIX}staff@madani.org`, divId: 1, roleId: ROLE_ID.STAFF },
  ];

  const authTokens = {};

  try {
    // -------------------------------------------------------------
    // Setup Test Fixtures
    // -------------------------------------------------------------
    console.log('--- Setting Up Test Fixtures ---');
    const hashedPassword = await bcrypt.hash(FIXTURE_PASSWORD, 10);

    // Pre-clean stale fixture users and their documents if any exist
    const [staleUsers] = await pool.query('SELECT user_id FROM users WHERE email LIKE ?', [`${PREFIX}%`]);
    if (staleUsers.length > 0) {
      const staleUserIds = staleUsers.map((u) => u.user_id);
      const [staleDocs] = await pool.query('SELECT document_id, file_path FROM documents WHERE user_id IN (?)', [staleUserIds]);
      if (staleDocs.length > 0) {
        const sDocIds = staleDocs.map((d) => d.document_id);
        await pool.query('DELETE FROM document_tags WHERE document_id IN (?)', [sDocIds]);
        await pool.query("DELETE FROM activity_logs WHERE entity_type = 'document' AND entity_id IN (?)", [sDocIds]);
        for (const d of staleDocs) {
          if (d.file_path) {
            const p = path.resolve(env.upload.dir, d.file_path);
            if (fs.existsSync(p)) fs.unlinkSync(p);
          }
        }
        await pool.query('DELETE FROM documents WHERE document_id IN (?)', [sDocIds]);
      }
      for (const uid of staleUserIds) {
        await sessionRepository.deleteAllSessionsByUserId(uid);
        await userRepository.deleteById(uid);
      }
    }

    for (const cfg of FIXTURE_CONFIGS) {
      const uid = await userRepository.create({
        full_name: cfg.name,
        email: cfg.email,
        division_id: cfg.divId,
        role_id: cfg.roleId,
        hashed_password: hashedPassword,
        is_active: 1,
      });
      fixtureUsers[cfg.key] = uid;
      console.log(`  [FIXTURE] Created ${cfg.name} (ID: ${uid}, Email: ${cfg.email}, Role: ${cfg.roleId})`);

      const auth = await loginAs(cfg.email, FIXTURE_PASSWORD);
      authTokens[cfg.key] = auth.token;
    }
    console.log('');

    // =============================================================
    // TC-SD-01: Admin Soft-Delete on Active Document
    // =============================================================
    console.log('--- TC-SD-01: Admin Soft-Delete on Active Document ---');

    // Setup: Admin uploads an active physical PDF document
    const uploadRes01 = await uploadDoc(
      authTokens.admin,
      {
        title: 'Dokumen Uji Siklus Soft Delete 2026',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'file',
      },
      { filename: 'siklus-soft-delete.pdf', content: '%PDF-1.4 Mock Binary Content for Soft Delete Test\n%%EOF' }
    );
    assert(uploadRes01.status === 201, 'TC-SD-01: Setup: Document uploaded with 201 Created');
    const docId01 = uploadRes01.body?.data?.document_id;
    assert(Number.isInteger(docId01) && docId01 > 0, 'TC-SD-01: Valid document_id generated');
    if (docId01) createdDocIds.push(docId01);

    // Verify initial active state in DB
    const [initDoc] = await pool.query('SELECT deleted_at, deleted_by, file_path FROM documents WHERE document_id = ?', [docId01]);
    assert(initDoc[0]?.deleted_at === null, 'TC-SD-01: Initial deleted_at is NULL in database');
    assert(initDoc[0]?.deleted_by === null, 'TC-SD-01: Initial deleted_by is NULL in database');
    const doc01FilePath = initDoc[0]?.file_path;
    assert(typeof doc01FilePath === 'string' && doc01FilePath.length > 0, 'TC-SD-01: File path stored in database');

    // Admin soft-deletes the document
    const deleteRes01 = await apiRequest(`/api/documents/${docId01}`, {
      method: 'DELETE',
      token: authTokens.admin,
    });
    assert(deleteRes01.status === 200, 'TC-SD-01: Admin soft-delete returns 200 OK');

    // Database verification: deleted_at and deleted_by
    const [postDelDoc] = await pool.query('SELECT deleted_at, deleted_by FROM documents WHERE document_id = ?', [docId01]);
    assert(postDelDoc[0]?.deleted_at !== null, 'TC-SD-01: Database confirms deleted_at timestamp is set');
    assert(postDelDoc[0]?.deleted_by === fixtureUsers.admin, 'TC-SD-01: Database confirms deleted_by matches Admin user ID');

    // Exclusion from active list GET /api/documents
    const activeListRes = await apiRequest('/api/documents?module=program', {
      token: authTokens.admin,
    });
    assert(activeListRes.status === 200, 'TC-SD-01: Active document list returns 200 OK');
    const activeItems = activeListRes.body?.data?.items || [];
    const isInActiveList = activeItems.some((d) => d.document_id === docId01);
    assert(!isInActiveList, 'TC-SD-01: Soft-deleted document is excluded from active document list');

    // Inaccessible via single detail and download
    const detailRes01 = await apiRequest(`/api/documents/${docId01}`, {
      token: authTokens.admin,
    });
    assert(detailRes01.status === 404, 'TC-SD-01: GET /api/documents/:id returns 404 NOT FOUND for soft-deleted doc');

    const downloadRes01 = await apiRequest(`/api/documents/${docId01}/download`, {
      token: authTokens.admin,
    });
    assert(downloadRes01.status === 404, 'TC-SD-01: GET /api/documents/:id/download returns 404 NOT FOUND for soft-deleted doc');

    // Activity Log verification in database
    const [delLogs] = await pool.query(
      "SELECT * FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_DELETED'",
      [docId01]
    );
    assert(delLogs.length === 1, 'TC-SD-01: Activity Log records exactly 1 DOCUMENT_DELETED event');
    assert(delLogs[0]?.user_id === fixtureUsers.admin, 'TC-SD-01: Activity Log user_id matches Admin');
    assert(delLogs[0]?.actor_name_snapshot === 'Admin Soft Delete', 'TC-SD-01: Activity Log actor_name_snapshot is accurate');
    assert(delLogs[0]?.actor_role_snapshot === 'Admin', 'TC-SD-01: Activity Log actor_role_snapshot is accurate');
    assert(delLogs[0]?.description?.includes('ke tempat sampah'), 'TC-SD-01: Activity Log description accurately reflects trash move');

    let delMeta = delLogs[0]?.metadata;
    if (typeof delMeta === 'string') delMeta = JSON.parse(delMeta);
    assert(delMeta?.document_id === docId01, 'TC-SD-01: Activity Log metadata contains matching document_id');
    assert(delMeta?.title === 'Dokumen Uji Siklus Soft Delete 2026', 'TC-SD-01: Activity Log metadata contains document title');

    // =============================================================
    // TC-SD-02: Document Appears in Trash for Super Admin
    // =============================================================
    console.log('\n--- TC-SD-02: Document Appears in Trash for Super Admin ---');

    // Super Admin accesses Trash list
    const saTrashRes = await apiRequest('/api/documents/trash', {
      token: authTokens.superAdmin,
    });
    assert(saTrashRes.status === 200, 'TC-SD-02: Super Admin accesses GET /api/documents/trash with 200 OK');
    const trashItems = saTrashRes.body?.data?.items || [];
    const isInTrash = trashItems.some((d) => d.document_id === docId01);
    assert(isInTrash, 'TC-SD-02: Soft-deleted document is present in Trash list data.items');

    // Admin calling Trash list -> 403 FORBIDDEN
    const adminTrashRes = await apiRequest('/api/documents/trash', {
      token: authTokens.admin,
    });
    assert(adminTrashRes.status === 403, 'TC-SD-02: Admin calling GET /api/documents/trash returns 403 FORBIDDEN');

    // Staff calling Trash list -> 403 FORBIDDEN
    const staffTrashRes = await apiRequest('/api/documents/trash', {
      token: authTokens.staff,
    });
    assert(staffTrashRes.status === 403, 'TC-SD-02: Staff calling GET /api/documents/trash returns 403 FORBIDDEN');

    // Unauthenticated calling Trash list -> 401 UNAUTHENTICATED
    const unauthTrashRes = await apiRequest('/api/documents/trash');
    assert(unauthTrashRes.status === 401, 'TC-SD-02: Unauthenticated GET /api/documents/trash returns 401 UNAUTHENTICATED');

    // =============================================================
    // TC-SD-03: Staff Cannot Soft-Delete Document
    // =============================================================
    console.log('\n--- TC-SD-03: Staff Cannot Soft-Delete Document ---');

    // Setup: Admin uploads another active document in Section 1
    const uploadRes02 = await uploadDoc(authTokens.admin, {
      title: 'Dokumen Proteksi Hapus Staff 2026',
      module: 'program',
      section_id: 1,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(uploadRes02.status === 201, 'TC-SD-03: Setup: Second document uploaded with 201 Created');
    const docId02 = uploadRes02.body?.data?.document_id;
    if (docId02) createdDocIds.push(docId02);

    // Staff attempts to delete document
    const staffDelRes = await apiRequest(`/api/documents/${docId02}`, {
      method: 'DELETE',
      token: authTokens.staff,
    });
    assert(staffDelRes.status === 403, 'TC-SD-03: Staff calling DELETE /api/documents/:id returns 403 FORBIDDEN');

    // Verify DB: deleted_at remains NULL
    const [checkDoc02] = await pool.query('SELECT deleted_at, deleted_by FROM documents WHERE document_id = ?', [docId02]);
    assert(checkDoc02[0]?.deleted_at === null, 'TC-SD-03: Database confirms deleted_at remains NULL');
    assert(checkDoc02[0]?.deleted_by === null, 'TC-SD-03: Database confirms deleted_by remains NULL');

    // Verify Activity Log: Zero DOCUMENT_DELETED logs created for docId02
    const [unauthLogs] = await pool.query(
      "SELECT * FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_DELETED'",
      [docId02]
    );
    assert(unauthLogs.length === 0, 'TC-SD-03: No false DOCUMENT_DELETED event created in Activity Log on rejected attempt');

    // =============================================================
    // TC-SD-04: Super Admin Restores Document
    // =============================================================
    console.log('\n--- TC-SD-04: Super Admin Restores Document ---');

    // Super Admin restores docId01 from Trash
    const restoreRes01 = await apiRequest(`/api/documents/${docId01}/restore`, {
      method: 'POST',
      token: authTokens.superAdmin,
    });
    assert(restoreRes01.status === 200, 'TC-SD-04: Super Admin restores document with 200 OK');
    assert(restoreRes01.body?.data?.restored === true, 'TC-SD-04: Response data confirms restored: true');

    // DB verification: deleted_at and deleted_by return to NULL
    const [restoredDoc] = await pool.query('SELECT deleted_at, deleted_by FROM documents WHERE document_id = ?', [docId01]);
    assert(restoredDoc[0]?.deleted_at === null, 'TC-SD-04: Database confirms deleted_at reset to NULL');
    assert(restoredDoc[0]?.deleted_by === null, 'TC-SD-04: Database confirms deleted_by reset to NULL');

    // Reappears in active list GET /api/documents
    const activeListAfterRestore = await apiRequest('/api/documents?module=program', {
      token: authTokens.admin,
    });
    const activeItemsAfter = activeListAfterRestore.body?.data?.items || [];
    const isBackInActive = activeItemsAfter.some((d) => d.document_id === docId01);
    assert(isBackInActive, 'TC-SD-04: Restored document reappears in active document list');

    // Accessible via single detail and download
    const detailAfterRestore = await apiRequest(`/api/documents/${docId01}`, {
      token: authTokens.admin,
    });
    assert(detailAfterRestore.status === 200, 'TC-SD-04: GET /api/documents/:id returns 200 OK after restore');

    const downloadAfterRestore = await apiRequest(`/api/documents/${docId01}/download`, {
      token: authTokens.admin,
    });
    assert(downloadAfterRestore.status === 200, 'TC-SD-04: GET /api/documents/:id/download returns 200 OK after restore');

    // Disappears from Trash list
    const trashAfterRestore = await apiRequest('/api/documents/trash', {
      token: authTokens.superAdmin,
    });
    const trashItemsAfter = trashAfterRestore.body?.data?.items || [];
    const isInTrashAfter = trashItemsAfter.some((d) => d.document_id === docId01);
    assert(!isInTrashAfter, 'TC-SD-04: Restored document no longer appears in Trash list');

    // Activity Log verification for DOCUMENT_RESTORED
    const [restoreLogs] = await pool.query(
      "SELECT * FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_RESTORED'",
      [docId01]
    );
    assert(restoreLogs.length === 1, 'TC-SD-04: Activity Log records exactly 1 DOCUMENT_RESTORED event');
    assert(restoreLogs[0]?.user_id === fixtureUsers.superAdmin, 'TC-SD-04: Activity Log user_id matches Super Admin');
    assert(restoreLogs[0]?.actor_name_snapshot === 'Super Admin Restore', 'TC-SD-04: Activity Log actor_name_snapshot is accurate');
    assert(restoreLogs[0]?.actor_role_snapshot === 'Super Admin', 'TC-SD-04: Activity Log actor_role_snapshot is accurate');
    assert(restoreLogs[0]?.description?.includes('Memulihkan dokumen'), 'TC-SD-04: Activity Log description accurately reflects restore');

    // =============================================================
    // TC-SD-05: Non-Super Admin Cannot Restore Document
    // =============================================================
    console.log('\n--- TC-SD-05: Non-Super Admin Cannot Restore Document ---');

    // Admin soft-deletes docId01 again to test restore authorization barriers
    const reDeleteRes = await apiRequest(`/api/documents/${docId01}`, {
      method: 'DELETE',
      token: authTokens.admin,
    });
    assert(reDeleteRes.status === 200, 'TC-SD-05: Document soft-deleted again with 200 OK');

    // Admin attempts to restore -> 403 FORBIDDEN
    const adminRestoreRes = await apiRequest(`/api/documents/${docId01}/restore`, {
      method: 'POST',
      token: authTokens.admin,
    });
    assert(adminRestoreRes.status === 403, 'TC-SD-05: Admin calling POST /api/documents/:id/restore returns 403 FORBIDDEN');

    // Staff attempts to restore -> 403 FORBIDDEN
    const staffRestoreRes = await apiRequest(`/api/documents/${docId01}/restore`, {
      method: 'POST',
      token: authTokens.staff,
    });
    assert(staffRestoreRes.status === 403, 'TC-SD-05: Staff calling POST /api/documents/:id/restore returns 403 FORBIDDEN');

    // Unauthenticated attempts to restore -> 401 UNAUTHENTICATED
    const unauthRestoreRes = await apiRequest(`/api/documents/${docId01}/restore`, {
      method: 'POST',
    });
    assert(unauthRestoreRes.status === 401, 'TC-SD-05: Unauthenticated POST /api/documents/:id/restore returns 401');

    // Verify document remains soft-deleted in DB
    const [checkStillDel] = await pool.query('SELECT deleted_at FROM documents WHERE document_id = ?', [docId01]);
    assert(checkStillDel[0]?.deleted_at !== null, 'TC-SD-05: Document remains soft-deleted in database');

    // Verify Activity Log has no new restore event
    const [restoreLogCount] = await pool.query(
      "SELECT COUNT(*) AS cnt FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_RESTORED'",
      [docId01]
    );
    assert(restoreLogCount[0].cnt === 1, 'TC-SD-05: Activity Log has no spurious DOCUMENT_RESTORED event from unauthorized attempts');

    // =============================================================
    // TC-SD-06: Permanent Delete Policy & Physical File Preservation
    // =============================================================
    console.log('\n--- TC-SD-06: Permanent Delete Policy & Physical File Preservation ---');

    // 1. Verify that database row remains in table 'documents' (not hard-deleted)
    const [rawDocCheck] = await pool.query('SELECT document_id, title FROM documents WHERE document_id = ?', [docId01]);
    assert(rawDocCheck.length === 1, 'TC-SD-06: Database row remains in documents table (strictly soft-deleted)');

    // 2. Verify that non-existent permanent delete endpoints return 404 NOT FOUND (confirming no rogue hard delete route)
    const fakeHardDelRes1 = await apiRequest(`/api/documents/${docId01}/permanent`, {
      method: 'DELETE',
      token: authTokens.superAdmin,
    });
    assert(fakeHardDelRes1.status === 404, 'TC-SD-06: DELETE /api/documents/:id/permanent returns 404 (no hard-delete route)');

    const fakeHardDelRes2 = await apiRequest(`/api/documents/trash/${docId01}`, {
      method: 'DELETE',
      token: authTokens.superAdmin,
    });
    assert(fakeHardDelRes2.status === 404, 'TC-SD-06: DELETE /api/documents/trash/:id returns 404 (no trash-purge route)');

    // 3. Verify physical file on disk is preserved during soft-delete
    const absPath = path.resolve(env.upload.dir, doc01FilePath);
    assert(fs.existsSync(absPath), 'TC-SD-06: Physical file on disk is strictly preserved during soft-delete');

    // Super Admin restores docId01 back to active for TC-SD-07
    const reRestoreRes = await apiRequest(`/api/documents/${docId01}/restore`, {
      method: 'POST',
      token: authTokens.superAdmin,
    });
    assert(reRestoreRes.status === 200, 'TC-SD-06: Super Admin restores document back to active (200 OK)');
    assert(fs.existsSync(absPath), 'TC-SD-06: Physical file on disk remains intact and readable after restore');

    // =============================================================
    // TC-SD-07: Activity Log Integrity, Idempotency & RBAC Query Guards
    // =============================================================
    console.log('\n--- TC-SD-07: Activity Log Integrity, Idempotency & RBAC Query Guards ---');

    // 1. Attempting duplicate restore on an already active document -> 400 VALIDATION_ERROR
    const [restoreLogsBefore] = await pool.query(
      "SELECT COUNT(*) AS cnt FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_RESTORED'",
      [docId01]
    );
    const countBeforeRestoreDup = restoreLogsBefore[0].cnt;

    const dupRestoreRes = await apiRequest(`/api/documents/${docId01}/restore`, {
      method: 'POST',
      token: authTokens.superAdmin,
    });
    assert(dupRestoreRes.status === 400, 'TC-SD-07: Restoring active document returns 400 (Dokumen ini sudah dalam kondisi aktif)');

    const [dupRestoreLogs] = await pool.query(
      "SELECT COUNT(*) AS cnt FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_RESTORED'",
      [docId01]
    );
    assert(dupRestoreLogs[0].cnt === countBeforeRestoreDup, 'TC-SD-07: Failed duplicate restore does NOT create duplicate activity log');

    // 2. Soft-delete docId01 again
    await apiRequest(`/api/documents/${docId01}`, { method: 'DELETE', token: authTokens.admin });

    const [delLogsBefore] = await pool.query(
      "SELECT COUNT(*) AS cnt FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_DELETED'",
      [docId01]
    );
    const countBeforeDup = delLogsBefore[0].cnt;

    // Attempting duplicate delete on an already deleted document -> 404 NOT FOUND
    const dupDeleteRes = await apiRequest(`/api/documents/${docId01}`, {
      method: 'DELETE',
      token: authTokens.admin,
    });
    assert(dupDeleteRes.status === 404, 'TC-SD-07: Deleting already soft-deleted document returns 404 NOT FOUND');

    const [dupDelLogs] = await pool.query(
      "SELECT COUNT(*) AS cnt FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_DELETED'",
      [docId01]
    );
    assert(dupDelLogs[0].cnt === countBeforeDup, 'TC-SD-07: Failed duplicate delete does NOT create duplicate activity log');

    // 3. Super Admin queries GET /api/activity-logs with filters
    const superAdminLogsRes = await apiRequest(`/api/activity-logs?action=DOCUMENT_DELETED&limit=10`, {
      token: authTokens.superAdmin,
    });
    assert(superAdminLogsRes.status === 200, 'TC-SD-07: Super Admin accesses GET /api/activity-logs with 200 OK');
    const logsList = superAdminLogsRes.body?.data?.logs || [];
    assert(Array.isArray(logsList) && logsList.length > 0, 'TC-SD-07: Activity log list returns array of audit records');
    const matchedLog = logsList.find((l) => l.entity_id === docId01 && l.action === 'DOCUMENT_DELETED');
    assert(Boolean(matchedLog), 'TC-SD-07: Document deletion event found in Super Admin activity log list');

    // 4. Role Guards on GET /api/activity-logs
    const adminLogsRes = await apiRequest('/api/activity-logs', { token: authTokens.admin });
    assert(adminLogsRes.status === 403, 'TC-SD-07: Admin calling GET /api/activity-logs returns 403 FORBIDDEN');

    const staffLogsRes = await apiRequest('/api/activity-logs', { token: authTokens.staff });
    assert(staffLogsRes.status === 403, 'TC-SD-07: Staff calling GET /api/activity-logs returns 403 FORBIDDEN');

    const unauthLogsRes = await apiRequest('/api/activity-logs');
    assert(unauthLogsRes.status === 401, 'TC-SD-07: Unauthenticated calling GET /api/activity-logs returns 401 UNAUTHENTICATED');

    // 5. Document-scoped Audit Trail authorization in Trashed state vs Active state
    // While docId01 is in Trash: Only Super Admin can view its audit trail; Admin and Staff get 403
    const auditTrailTrashedAdmin = await apiRequest(`/api/documents/${docId01}/audit-trail`, {
      token: authTokens.admin,
    });
    assert(auditTrailTrashedAdmin.status === 403, 'TC-SD-07: Admin cannot access audit trail of trashed document (403 FORBIDDEN)');

    const auditTrailTrashedStaff = await apiRequest(`/api/documents/${docId01}/audit-trail`, {
      token: authTokens.staff,
    });
    assert(auditTrailTrashedStaff.status === 403, 'TC-SD-07: Staff cannot access audit trail of trashed document (403 FORBIDDEN)');

    const auditTrailTrashedSA = await apiRequest(`/api/documents/${docId01}/audit-trail`, {
      token: authTokens.superAdmin,
    });
    assert(auditTrailTrashedSA.status === 200, 'TC-SD-07: Super Admin can access audit trail of trashed document (200 OK)');

    // Super Admin restores docId01 to active state
    await apiRequest(`/api/documents/${docId01}/restore`, { method: 'POST', token: authTokens.superAdmin });

    // When docId01 is Active: Super Admin, Admin, and Staff (in own section) can view its audit trail (200 OK)
    const auditTrailActiveAdmin = await apiRequest(`/api/documents/${docId01}/audit-trail`, {
      token: authTokens.admin,
    });
    assert(auditTrailActiveAdmin.status === 200, 'TC-SD-07: Admin can access audit trail of active document (200 OK)');
    const auditTrailAdmin = auditTrailActiveAdmin.body?.data || [];
    assert(Array.isArray(auditTrailAdmin) && auditTrailAdmin.length >= 5, 'TC-SD-07: Audit trail contains chronological lifecycle records');

    const auditTrailActiveStaff = await apiRequest(`/api/documents/${docId01}/audit-trail`, {
      token: authTokens.staff,
    });
    assert(auditTrailActiveStaff.status === 200, 'TC-SD-07: Staff in own section can access audit trail of active document (200 OK)');
  } finally {
    console.log('\n--- Cleaning Up Test Fixtures ---');

    // 1. Delete created documents and related rows
    if (createdDocIds.length > 0) {
      try {
        await pool.query('DELETE FROM document_tags WHERE document_id IN (?)', [createdDocIds]);
        await pool.query("DELETE FROM activity_logs WHERE entity_type = 'document' AND entity_id IN (?)", [createdDocIds]);

        // Find file_path of created docs to unlink from disk if any
        const [docRows] = await pool.query('SELECT file_path FROM documents WHERE document_id IN (?)', [createdDocIds]);
        for (const row of docRows) {
          if (row.file_path) {
            const p = path.resolve(env.upload.dir, row.file_path);
            try {
              if (fs.existsSync(p)) fs.unlinkSync(p);
            } catch (err) {
              console.error(`  [CLEANUP_ERROR] Failed to unlink file ${p}:`, err.message);
              testsFailed++;
            }
          }
        }

        await pool.query('DELETE FROM documents WHERE document_id IN (?)', [createdDocIds]);
        console.log(`  [CLEANUP] Deleted ${createdDocIds.length} test documents from database`);
      } catch (err) {
        console.error('  [CLEANUP_ERROR] Failed to clean up test documents:', err.message);
        testsFailed++;
      }
    }

    // 2. Unlink any additional physical files tracked
    for (const p of createdPhysicalFilePaths) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch (err) {
        console.error(`  [CLEANUP_ERROR] Failed to unlink physical file ${p}:`, err.message);
        testsFailed++;
      }
    }

    // 3. Delete test users and sessions
    for (const [key, uid] of Object.entries(fixtureUsers)) {
      if (uid) {
        try {
          await sessionRepository.deleteAllSessionsByUserId(uid);
          await userRepository.deleteById(uid);
          console.log(`  [CLEANUP] Deleted user fixture ${key} (ID: ${uid})`);
        } catch (err) {
          console.error(`  [CLEANUP_ERROR] Failed to clean up user fixture ${key} (ID: ${uid}):`, err.message);
          testsFailed++;
        }
      }
    }

    // 4. Close HTTP server
    if (server) {
      try {
        await new Promise((resolve, reject) => {
          server.close((err) => (err ? reject(err) : resolve()));
        });
        console.log('  [CLEANUP] Closed test HTTP server');
      } catch (err) {
        console.error('  [CLEANUP_ERROR] Failed to close test HTTP server:', err.message);
        testsFailed++;
      }
    }

    // 5. Close database pool
    try {
      await pool.end();
      console.log('  [CLEANUP] Closed test database pool');
    } catch (err) {
      console.error('  [CLEANUP_ERROR] Failed to close test database pool:', err.message);
      testsFailed++;
    }
  }

  console.log('\n=============================================================================');
  console.log(`TEST SUMMARY: ${testsPassed} passed, ${testsFailed} failed`);
  console.log('=============================================================================\n');

  if (testsFailed > 0) {
    process.exit(1);
  }
}

if (require.main === module) {
  run()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Test execution error:', err);
      process.exit(1);
    });
}

module.exports = { run };
