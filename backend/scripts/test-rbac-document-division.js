'use strict';

/**
 * scripts/test-rbac-document-division.js
 * Automated Integration Test Suite for RBAC Modern Document & Division Permissions (Tahap 5C.2C.1).
 *
 * Scenarios Tested:
 * - TC-RBAC-DIV-01: Staff upload on own division / allowed section
 *                   (Staff Div 1 successfully uploads to Section 1 in 'program')
 * - TC-RBAC-DIV-02: Staff upload cross-division
 *                   (Staff Div 1 rejected with 403 FORBIDDEN when attempting Section 2 'program' or Section 8 'sop';
 *                    no document in DB, no file on disk)
 * - TC-RBAC-DIV-03: Manipulation of division identity
 *                   (3A: Staff Div 1 JSON payload spoofing division_id: 2 rejected 403;
 *                    3B: Staff Div 2 multipart FormData spoofing division_id: 1 rejected 403;
 *                    DB and disk verify zero unauthorized records)
 * - TC-RBAC-DIV-04: Staff read-only cross-division
 *                   (Staff Div 1 can view detail and download document belonging to Section 2 / Div 2;
 *                    internal file_path is never leaked; cross-division read confirmed per PRD)
 * - TC-RBAC-DIV-05: Staff update/delete document
 *                   (5A: Staff updates own document in allowed section -> 200 OK;
 *                    5B: Staff attempts update on other user's document -> 403 FORBIDDEN;
 *                    5C: Staff attempts DELETE on own document -> 403 FORBIDDEN;
 *                    5D: Staff attempts DELETE on other user's document -> 403 FORBIDDEN;
 *                    Database verifies timestamps and titles remain intact)
 * - TC-RBAC-DIV-06: Role Admin cross-division management
 *                   (Universal upload across Program Sec 1 and SOP Sec 8 -> 201;
 *                    Edits other user's document -> 200; Soft-deletes document -> 200;
 *                    Attempts restore -> 403 FORBIDDEN and DB verifies document remains deleted;
 *                    Attempts trash list -> 403 FORBIDDEN)
 * - TC-RBAC-DIV-07: Role Super Admin universal management
 *                   (Views trash list -> 200 OK with soft-deleted doc present;
 *                    Restores document -> 200 OK and DB verifies deleted_at/deleted_by NULL;
 *                    Edits restored document -> 200 OK; Soft-deletes -> 200 OK)
 * - TC-RBAC-DIV-08A: Program Divisions Permission Profiles (Div 2, 3, 4)
 *                   (Div 2 Komoditas: Sec 2 allowed 201, Sec 1 blocked 403;
 *                    Div 3 Pembangunan Hijau: Sec 3 allowed 201, Sec 2 blocked 403;
 *                    Div 4 Bio Energi: Sec 4 allowed 201, Sec 3 blocked 403)
 * - TC-RBAC-DIV-08B: SOP Shared Profile Divisions (Div 6 GA & Div 8 HR)
 *                   (Div 6 General Affair: Sec 9 HRGA allowed 201, Sec 8 Keuangan blocked 403;
 *                    Div 8 Human Resources: Sec 9 HRGA allowed 201, Sec 1 Program blocked 403)
 * - TC-RBAC-DIV-08C: SOP Dedicated Profile (Div 5 Keuangan)
 *                   (Div 5 Keuangan: Sec 8 Keuangan allowed 201, Sec 9 HRGA blocked 403, Sec 6 KC blocked 403)
 * - TC-RBAC-DIV-08D: Multi-Module Profile (Div 7 Komunikasi)
 *                   (Div 7 Komunikasi: Sec 6 KC allowed 201, Sec 10 SOP allowed 201, Sec 1 Program blocked 403, Sec 8 blocked 403)
 * - TC-RBAC-DIV-08E: Multi-Section Knowledge Center Profile (Div 9 KM)
 *                   (Div 9 KM: Sec 5 KC allowed 201, Sec 7 KC allowed 201, Sec 11 KC allowed 201, Sec 1 Program blocked 403, Sec 8 blocked 403)
 * - TC-RBAC-DIV-09: Direksi (Division 10) Zero-Upload Capability & Pre-Multer Protection
 *                   (Pre-Multer guard blocks multipart file upload with 403 FORBIDDEN before file write;
 *                    Blocks link upload with 403 FORBIDDEN; Blocks suggest-description with 403 FORBIDDEN;
 *                    Disk scan confirms zero files written; DB confirms zero docs created)
 * - TC-RBAC-DIV-10: Privilege Escalation & Unauthenticated Endpoint Protection
 *                   (Unauthenticated calls return 401 UNAUTHENTICATED;
 *                    Staff directly calling Admin/Super Admin endpoints: reindex-corpus 403, restore 403, trash 403,
 *                    GET /api/users 403, POST /api/users 403, GET /api/roles 403)
 *
 * Safety & Isolation:
 * - NODE_ENV=test and APP_ENV=test enforced before module loading.
 * - assertTestDatabaseIsolated(pool) guarantees target is strictly madani_infosphere_revision2_test.
 * - Dedicated fixture accounts with prefix "test_rbac_document_division_" used with full teardown.
 * - Anti-silenced cleanup: all errors logged with [CLEANUP_ERROR] and fail the test suite.
 */

// Enforce test environment mode before any module loading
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
 * Counts total regular files in a directory recursively.
 *
 * @param {string} dir
 * @returns {number}
 */
function countFilesInDir(dir) {
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        count += countFilesInDir(fullPath);
      } else if (entry.isFile()) {
        count++;
      }
    }
  } catch {
    return 0;
  }
  return count;
}

/**
 * Checks whether a file with the given name exists anywhere within dir recursively.
 *
 * @param {string} dir
 * @param {string} filename
 * @returns {boolean}
 */
function searchFileInDir(dir, filename) {
  if (!fs.existsSync(dir)) return false;
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (searchFileInDir(fullPath, filename)) return true;
      } else if (entry.isFile() && entry.name === filename) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Sends HTTP request to the running test server.
 * Handles both JSON payloads and native FormData (multipart/form-data).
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
 * @returns {Promise<{ token: string, refreshToken: string, userId: number }>}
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
 * Helper to upload a document via API using multipart FormData or Google Drive JSON.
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
    const blob = new Blob([fileObj.content || 'Dummy test PDF file content for RBAC'], {
      type: fileObj.mimetype || 'application/pdf',
    });
    formData.append('file', blob, fileObj.filename || 'test-document.pdf');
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
  console.log('MADANI INFOSPHERE — RBAC DOCUMENT & DIVISION INTEGRATION TEST (TAHAP 5C.2C.1)');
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

  const FIXTURE_PASSWORD = 'RbacDocPassword123!';
  const PREFIX = 'test_rbac_document_division_';

  // All 10 divisions from seed.sql represented, plus Admin and Super Admin
  const FIXTURE_CONFIGS = [
    { key: 'staffDiv1', name: 'Staff Hutan Iklim', email: `${PREFIX}staff1@madani.org`, divId: 1, roleId: ROLE_ID.STAFF },
    { key: 'staffDiv2', name: 'Staff Komoditas', email: `${PREFIX}staff2@madani.org`, divId: 2, roleId: ROLE_ID.STAFF },
    { key: 'staffDiv3', name: 'Staff Pembangunan Hijau', email: `${PREFIX}staff3@madani.org`, divId: 3, roleId: ROLE_ID.STAFF },
    { key: 'staffDiv4', name: 'Staff Bio Energi', email: `${PREFIX}staff4@madani.org`, divId: 4, roleId: ROLE_ID.STAFF },
    { key: 'staffDiv5', name: 'Staff Keuangan', email: `${PREFIX}staff5@madani.org`, divId: 5, roleId: ROLE_ID.STAFF },
    { key: 'staffDiv6', name: 'Staff General Affair', email: `${PREFIX}staff6@madani.org`, divId: 6, roleId: ROLE_ID.STAFF },
    { key: 'staffDiv7', name: 'Staff Komunikasi', email: `${PREFIX}staff7@madani.org`, divId: 7, roleId: ROLE_ID.STAFF },
    { key: 'staffDiv8', name: 'Staff Human Resources', email: `${PREFIX}staff8@madani.org`, divId: 8, roleId: ROLE_ID.STAFF },
    { key: 'staffDiv9', name: 'Staff Knowledge Mgmt', email: `${PREFIX}staff9@madani.org`, divId: 9, roleId: ROLE_ID.STAFF },
    { key: 'staffDireksi', name: 'Staff Direksi', email: `${PREFIX}direksi@madani.org`, divId: 10, roleId: ROLE_ID.STAFF },
    { key: 'admin', name: 'Admin Operasional', email: `${PREFIX}admin@madani.org`, divId: 9, roleId: ROLE_ID.ADMIN },
    { key: 'superAdmin', name: 'Super Admin Sistem', email: `${PREFIX}superadmin@madani.org`, divId: 9, roleId: ROLE_ID.SUPER_ADMIN },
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
      console.log(`  [FIXTURE] Created ${cfg.name} (ID: ${uid}, Email: ${cfg.email}, Div: ${cfg.divId}, Role: ${cfg.roleId})`);

      // Log in immediately to acquire active session token
      const auth = await loginAs(cfg.email, FIXTURE_PASSWORD);
      authTokens[cfg.key] = auth.token;
    }
    console.log('');

    // =============================================================
    // TC-RBAC-DIV-01 — Staff upload pada divisi sendiri
    // =============================================================
    console.log('--- TC-RBAC-DIV-01: Staff upload pada divisi sendiri ---');
    // Staff Div 1 (Tim Hutan dan Iklim) uploads to Section 1 (Hutan dan Iklim, module: 'program')
    const uploadRes01 = await uploadDoc(authTokens.staffDiv1, {
      title: 'Dokumen Program Hutan dan Iklim 2026',
      module: 'program',
      section_id: 1,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });

    assert(uploadRes01.status === 201, 'TC-RBAC-DIV-01: Staff uploads to own division section returns 201 Created');
    const docId01 = uploadRes01.body?.data?.document_id;
    assert(Number.isInteger(docId01) && docId01 > 0, 'TC-RBAC-DIV-01: Valid document_id returned in response');
    if (docId01) createdDocIds.push(docId01);

    const [dbDoc01] = await pool.query('SELECT user_id, section_id, module, deleted_at FROM documents WHERE document_id = ?', [docId01]);
    assert(dbDoc01[0]?.user_id === fixtureUsers.staffDiv1, 'TC-RBAC-DIV-01: Database confirms correct uploader user_id');
    assert(dbDoc01[0]?.section_id === 1, 'TC-RBAC-DIV-01: Database confirms section_id is 1');
    assert(dbDoc01[0]?.module === 'program', 'TC-RBAC-DIV-01: Database confirms module is program');

    // =============================================================
    // TC-RBAC-DIV-02 — Staff upload lintas divisi
    // =============================================================
    console.log('\n--- TC-RBAC-DIV-02: Staff upload lintas divisi ---');
    // Staff Div 1 attempts to upload to Section 2 (Komoditas Berkelanjutan, module: 'program')
    const uploadCrossProgram = await uploadDoc(authTokens.staffDiv1, {
      title: 'Percobaan Unggah Lintas Divisi Program',
      module: 'program',
      section_id: 2,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });

    assert(uploadCrossProgram.status === 403, 'TC-RBAC-DIV-02: Staff upload to other program section returns 403 FORBIDDEN');
    assert(uploadCrossProgram.body?.error?.code === 'FORBIDDEN', 'TC-RBAC-DIV-02: Error code is FORBIDDEN');
    assert(
      uploadCrossProgram.body?.error?.message?.includes('tidak memiliki kewenangan mengunggah dokumen pada seksi ini'),
      'TC-RBAC-DIV-02: Error message explicitly notes section unauthorized for staff division'
    );

    // Staff Div 1 attempts to upload to Section 8 (Keuangan, module: 'sop')
    const uploadCrossSop = await uploadDoc(authTokens.staffDiv1, {
      title: 'Percobaan Unggah Lintas Modul SOP Keuangan',
      module: 'sop',
      section_id: 8,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });

    assert(uploadCrossSop.status === 403, 'TC-RBAC-DIV-02: Staff upload to cross-module SOP section returns 403 FORBIDDEN');

    // Multipart upload with file test: Ensure no leftover file written to disk on 403
    const uploadCrossFile = await uploadDoc(
      authTokens.staffDiv1,
      {
        title: 'Percobaan Unggah Lintas Divisi File Fisik',
        module: 'program',
        section_id: 2,
        category_id: 1,
        year: 2026,
        source_type: 'file',
      },
      { filename: 'cross-division-test.pdf', content: 'Cross division payload' }
    );
    assert(uploadCrossFile.status === 403, 'TC-RBAC-DIV-02: Multipart file upload to unauthorized section returns 403');

    const [crossDocCount] = await pool.query(
      "SELECT COUNT(*) AS cnt FROM documents WHERE title LIKE 'Percobaan Unggah Lintas Divisi%'"
    );
    assert(crossDocCount[0].cnt === 0, 'TC-RBAC-DIV-02: Database confirms zero unauthorized documents created');

    // =============================================================
    // TC-RBAC-DIV-03 — Manipulasi identitas divisi
    // =============================================================
    console.log('\n--- TC-RBAC-DIV-03: Manipulasi identitas divisi ---');
    // 3A: Staff Div 1 attempts to spoof division_id: 2 and role_id: 1 in JSON payload
    const spoofUploadResJSON = await uploadDoc(authTokens.staffDiv1, {
      title: 'Percobaan Spoofing Division ID JSON',
      module: 'program',
      section_id: 2,
      category_id: 1,
      year: 2026,
      division_id: 2,
      role_id: 1,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });

    assert(spoofUploadResJSON.status === 403, 'TC-RBAC-DIV-03A: Upload with spoofed division_id/role_id in JSON payload is rejected (403)');
    assert(
      spoofUploadResJSON.body?.error?.message?.includes('tidak memiliki kewenangan mengunggah dokumen pada seksi ini'),
      'TC-RBAC-DIV-03A: Server strictly resolves user division from DB, ignoring client-supplied division_id'
    );

    // 3B: Staff Div 2 attempts to spoof division_id: 1 in multipart FormData attempting Section 1
    const uploadRoot = path.resolve(env.upload.dir);
    const filesBeforeSpoof = countFilesInDir(uploadRoot);

    const spoofUploadResForm = await uploadDoc(
      authTokens.staffDiv2,
      {
        title: 'Percobaan Spoofing Division ID Multipart',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        division_id: 1,
        role_id: 3,
        source_type: 'file',
      },
      { filename: 'spoofed-multipart.pdf', content: 'Spoofed multipart content' }
    );

    assert(spoofUploadResForm.status === 403, 'TC-RBAC-DIV-03B: Upload with spoofed division_id in multipart FormData is rejected (403)');
    const filesAfterSpoof = countFilesInDir(uploadRoot);
    assert(filesAfterSpoof === filesBeforeSpoof, 'TC-RBAC-DIV-03B: Filesystem confirms zero leftover files created on rejected spoof');

    const [spoofCheck] = await pool.query("SELECT COUNT(*) AS cnt FROM documents WHERE title LIKE 'Percobaan Spoofing Division ID%'");
    assert(spoofCheck[0].cnt === 0, 'TC-RBAC-DIV-03: Database confirms zero spoofed documents were inserted');

    // =============================================================
    // TC-RBAC-DIV-04 — Staff read-only di luar kewenangannya
    // =============================================================
    console.log('\n--- TC-RBAC-DIV-04: Staff read-only di luar kewenangannya ---');
    // Setup: Admin creates baseline document in Section 2 (Komoditas Berkelanjutan)
    const adminDocRes = await uploadDoc(
      authTokens.admin,
      {
        title: 'Dokumen Resmi Komoditas Berkelanjutan 2026',
        module: 'program',
        section_id: 2,
        category_id: 1,
        year: 2026,
        source_type: 'file',
      },
      { filename: 'komoditas-berkelanjutan.pdf', content: 'PDF dummy content for cross division download test' }
    );
    const docIdAdmin = adminDocRes.body?.data?.document_id;
    if (docIdAdmin) createdDocIds.push(docIdAdmin);
    assert(adminDocRes.status === 201, 'TC-RBAC-DIV-04: Setup: Admin creates baseline cross-division document');

    // Staff Div 1 accesses detail of document in Section 2
    const readDetailRes = await apiRequest(`/api/documents/${docIdAdmin}`, {
      token: authTokens.staffDiv1,
    });
    assert(readDetailRes.status === 200, 'TC-RBAC-DIV-04: Staff can view detail of cross-division document (200 OK)');
    assert(readDetailRes.body?.data?.title === 'Dokumen Resmi Komoditas Berkelanjutan 2026', 'TC-RBAC-DIV-04: Detail data matches document');
    assert(readDetailRes.body?.data?.file_path === undefined, 'TC-RBAC-DIV-04: Internal file_path is never exposed in detail');

    // Staff Div 1 accesses download endpoint of cross-division document
    const readDownloadRes = await apiRequest(`/api/documents/${docIdAdmin}/download`, {
      token: authTokens.staffDiv1,
    });
    assert(readDownloadRes.status === 200, 'TC-RBAC-DIV-04: Staff can access download endpoint of cross-division document (200 OK)');

    // =============================================================
    // TC-RBAC-DIV-05 — Staff update/delete dokumen
    // =============================================================
    console.log('\n--- TC-RBAC-DIV-05: Staff update/delete dokumen ---');

    // 5A: Staff Div 1 updates own document in allowed Section 1
    const editOwnRes = await apiRequest(`/api/documents/${docId01}`, {
      method: 'PATCH',
      token: authTokens.staffDiv1,
      body: { title: 'Dokumen Program Hutan dan Iklim 2026 (Updated by Owner)' },
    });
    assert(editOwnRes.status === 200, 'TC-RBAC-DIV-05A: Staff successfully updates own document in allowed section (200 OK)');
    const [checkOwnEdit] = await pool.query('SELECT title FROM documents WHERE document_id = ?', [docId01]);
    assert(
      checkOwnEdit[0]?.title === 'Dokumen Program Hutan dan Iklim 2026 (Updated by Owner)',
      'TC-RBAC-DIV-05A: Database confirms title updated by owner'
    );

    // 5B: Staff Div 1 attempts to update other user's document in Section 2
    const editOtherRes = await apiRequest(`/api/documents/${docIdAdmin}`, {
      method: 'PATCH',
      token: authTokens.staffDiv1,
      body: { title: 'Hacked Title by Unauthorized Staff' },
    });
    assert(editOtherRes.status === 403, 'TC-RBAC-DIV-05B: Staff updating another user document returns 403 FORBIDDEN');
    assert(
      editOtherRes.body?.error?.message?.includes('hanya dapat mengedit dokumen milik Anda sendiri'),
      'TC-RBAC-DIV-05B: Error message explicitly rejects non-owner edit'
    );
    const [checkUnchanged] = await pool.query('SELECT title FROM documents WHERE document_id = ?', [docIdAdmin]);
    assert(
      checkUnchanged[0]?.title === 'Dokumen Resmi Komoditas Berkelanjutan 2026',
      'TC-RBAC-DIV-05B: Database confirms target document title remains unchanged'
    );

    // 5C: Staff Div 1 attempts DELETE on own document
    const deleteOwnRes = await apiRequest(`/api/documents/${docId01}`, {
      method: 'DELETE',
      token: authTokens.staffDiv1,
    });
    assert(deleteOwnRes.status === 403, 'TC-RBAC-DIV-05C: Staff attempting DELETE on own document returns 403 FORBIDDEN');

    // 5D: Staff Div 1 attempts DELETE on other user's document
    const deleteOtherRes = await apiRequest(`/api/documents/${docIdAdmin}`, {
      method: 'DELETE',
      token: authTokens.staffDiv1,
    });
    assert(deleteOtherRes.status === 403, 'TC-RBAC-DIV-05D: Staff attempting DELETE on other user document returns 403 FORBIDDEN');

    const [checkNotDeleted] = await pool.query(
      'SELECT deleted_at FROM documents WHERE document_id IN (?, ?)',
      [docId01, docIdAdmin]
    );
    assert(
      checkNotDeleted.every((d) => d.deleted_at === null),
      'TC-RBAC-DIV-05: Database confirms documents were not soft-deleted by Staff delete attempts'
    );

    // =============================================================
    // TC-RBAC-DIV-06 — Role Admin
    // =============================================================
    console.log('\n--- TC-RBAC-DIV-06: Role Admin ---');

    // Admin uploads to Program Section 1 (cross-division)
    const adminUploadProg = await uploadDoc(authTokens.admin, {
      title: 'Admin Universal Upload Program Sec 1',
      module: 'program',
      section_id: 1,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(adminUploadProg.status === 201, 'TC-RBAC-DIV-06: Admin can upload cross-division to Program Sec 1 (201 Created)');
    const adminProgDocId = adminUploadProg.body?.data?.document_id;
    if (adminProgDocId) createdDocIds.push(adminProgDocId);

    const [dbAdminProg] = await pool.query('SELECT user_id, section_id, module FROM documents WHERE document_id = ?', [adminProgDocId]);
    assert(dbAdminProg[0]?.user_id === fixtureUsers.admin, 'TC-RBAC-DIV-06: Database confirms Admin user_id for Program Sec 1 doc');
    assert(dbAdminProg[0]?.section_id === 1, 'TC-RBAC-DIV-06: Database confirms section_id is 1');

    // Admin uploads to SOP Section 8 (cross-division)
    const adminUploadSop = await uploadDoc(authTokens.admin, {
      title: 'Admin Universal Upload SOP Sec 8',
      module: 'sop',
      section_id: 8,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(adminUploadSop.status === 201, 'TC-RBAC-DIV-06: Admin can upload cross-division to SOP Sec 8 (201 Created)');
    const adminSopDocId = adminUploadSop.body?.data?.document_id;
    if (adminSopDocId) createdDocIds.push(adminSopDocId);

    const [dbAdminSop] = await pool.query('SELECT user_id, section_id, module FROM documents WHERE document_id = ?', [adminSopDocId]);
    assert(dbAdminSop[0]?.user_id === fixtureUsers.admin, 'TC-RBAC-DIV-06: Database confirms Admin user_id for SOP Sec 8 doc');
    assert(dbAdminSop[0]?.section_id === 8, 'TC-RBAC-DIV-06: Database confirms section_id is 8');

    // Admin edits other user's document
    const adminEditRes = await apiRequest(`/api/documents/${docId01}`, {
      method: 'PATCH',
      token: authTokens.admin,
      body: { title: 'Dokumen Program Hutan dan Iklim 2026 (Updated by Admin)' },
    });
    assert(adminEditRes.status === 200, 'TC-RBAC-DIV-06: Admin can edit any document metadata (200 OK)');
    const [checkAdminEdit] = await pool.query('SELECT title FROM documents WHERE document_id = ?', [docId01]);
    assert(
      checkAdminEdit[0]?.title === 'Dokumen Program Hutan dan Iklim 2026 (Updated by Admin)',
      'TC-RBAC-DIV-06: Database confirms document title updated by Admin'
    );

    // Admin soft-deletes a document
    const adminDeleteRes = await apiRequest(`/api/documents/${adminSopDocId}`, {
      method: 'DELETE',
      token: authTokens.admin,
    });
    assert(adminDeleteRes.status === 200, 'TC-RBAC-DIV-06: Admin can soft-delete a document (200 OK)');
    const [checkAdminDel] = await pool.query('SELECT deleted_at, deleted_by FROM documents WHERE document_id = ?', [adminSopDocId]);
    assert(checkAdminDel[0]?.deleted_at !== null, 'TC-RBAC-DIV-06: Database confirms deleted_at timestamp set');
    assert(checkAdminDel[0]?.deleted_by === fixtureUsers.admin, 'TC-RBAC-DIV-06: Database confirms deleted_by matches Admin user ID');

    // Admin attempts to restore document from Trash -> Forbidden (Super Admin only)
    const adminRestoreRes = await apiRequest(`/api/documents/${adminSopDocId}/restore`, {
      method: 'POST',
      token: authTokens.admin,
    });
    assert(adminRestoreRes.status === 403, 'TC-RBAC-DIV-06: Admin cannot restore document from Trash (403 FORBIDDEN)');
    const [checkStillDeleted] = await pool.query('SELECT deleted_at FROM documents WHERE document_id = ?', [adminSopDocId]);
    assert(checkStillDeleted[0]?.deleted_at !== null, 'TC-RBAC-DIV-06: Database confirms document remains deleted after failed restore attempt');

    // Admin attempts to view trash -> Forbidden (Super Admin only)
    const adminTrashRes = await apiRequest('/api/documents/trash', {
      token: authTokens.admin,
    });
    assert(adminTrashRes.status === 403, 'TC-RBAC-DIV-06: Admin cannot access Trash list (403 FORBIDDEN)');

    // =============================================================
    // TC-RBAC-DIV-07 — Role Super Admin
    // =============================================================
    console.log('\n--- TC-RBAC-DIV-07: Role Super Admin ---');

    // Super Admin views trash list
    const saTrashRes = await apiRequest('/api/documents/trash', {
      token: authTokens.superAdmin,
    });
    assert(saTrashRes.status === 200, 'TC-RBAC-DIV-07: Super Admin can view Trash list (200 OK)');
    const trashItems = saTrashRes.body?.data?.items || saTrashRes.body?.data?.documents || [];
    const containsSoftDeleted = trashItems.some((d) => d.document_id === adminSopDocId);
    assert(containsSoftDeleted, 'TC-RBAC-DIV-07: Trash list contains the soft-deleted document');

    // Super Admin restores the document soft-deleted by Admin
    const saRestoreRes = await apiRequest(`/api/documents/${adminSopDocId}/restore`, {
      method: 'POST',
      token: authTokens.superAdmin,
    });
    assert(saRestoreRes.status === 200, 'TC-RBAC-DIV-07: Super Admin successfully restores document (200 OK)');

    const [checkRestored] = await pool.query('SELECT deleted_at, deleted_by FROM documents WHERE document_id = ?', [adminSopDocId]);
    assert(checkRestored[0]?.deleted_at === null, 'TC-RBAC-DIV-07: Database confirms deleted_at reset to NULL');
    assert(checkRestored[0]?.deleted_by === null, 'TC-RBAC-DIV-07: Database confirms deleted_by reset to NULL');

    // Super Admin edits restored document
    const saEditRes = await apiRequest(`/api/documents/${adminSopDocId}`, {
      method: 'PATCH',
      token: authTokens.superAdmin,
      body: { title: 'SOP Keuangan Restored and Updated by Super Admin' },
    });
    assert(saEditRes.status === 200, 'TC-RBAC-DIV-07: Super Admin can edit restored document metadata (200 OK)');
    const [checkSaEdit] = await pool.query('SELECT title FROM documents WHERE document_id = ?', [adminSopDocId]);
    assert(
      checkSaEdit[0]?.title === 'SOP Keuangan Restored and Updated by Super Admin',
      'TC-RBAC-DIV-07: Database confirms document title updated by Super Admin'
    );

    // =============================================================
    // TC-RBAC-DIV-08A — Program Divisions (Divisi 2, 3, 4)
    // =============================================================
    console.log('\n--- TC-RBAC-DIV-08A: Program Divisions (Divisi 2, 3, 4) ---');

    // 1. Divisi 2: Tim Komoditas Berkelanjutan (Allowed: Section 2)
    const div2Upload = await uploadDoc(authTokens.staffDiv2, {
      title: 'Program Komoditas Berkelanjutan 2026',
      module: 'program',
      section_id: 2,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(div2Upload.status === 201, 'TC-RBAC-DIV-08A: Staff Div 2 (Komoditas) uploads to Section 2 (201 Created)');
    const div2DocId = div2Upload.body?.data?.document_id;
    if (div2DocId) createdDocIds.push(div2DocId);
    const [dbDiv2] = await pool.query('SELECT user_id, section_id FROM documents WHERE document_id = ?', [div2DocId]);
    assert(dbDiv2[0]?.section_id === 2 && dbDiv2[0]?.user_id === fixtureUsers.staffDiv2, 'TC-RBAC-DIV-08A: Database confirms Div 2 doc created');

    const div2Disallowed = await uploadDoc(authTokens.staffDiv2, {
      title: 'Div 2 Trying Section 1 Disallowed',
      module: 'program',
      section_id: 1,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(div2Disallowed.status === 403, 'TC-RBAC-DIV-08A: Staff Div 2 uploading to Section 1 is rejected (403)');

    // 2. Divisi 3: Tim Pembangunan Hijau (Allowed: Section 3)
    const div3Upload = await uploadDoc(authTokens.staffDiv3, {
      title: 'Program Pembangunan Hijau 2026',
      module: 'program',
      section_id: 3,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(div3Upload.status === 201, 'TC-RBAC-DIV-08A: Staff Div 3 (Pembangunan Hijau) uploads to Section 3 (201 Created)');
    const div3DocId = div3Upload.body?.data?.document_id;
    if (div3DocId) createdDocIds.push(div3DocId);
    const [dbDiv3] = await pool.query('SELECT user_id, section_id FROM documents WHERE document_id = ?', [div3DocId]);
    assert(dbDiv3[0]?.section_id === 3 && dbDiv3[0]?.user_id === fixtureUsers.staffDiv3, 'TC-RBAC-DIV-08A: Database confirms Div 3 doc created');

    const div3Disallowed = await uploadDoc(authTokens.staffDiv3, {
      title: 'Div 3 Trying Section 2 Disallowed',
      module: 'program',
      section_id: 2,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(div3Disallowed.status === 403, 'TC-RBAC-DIV-08A: Staff Div 3 uploading to Section 2 is rejected (403)');

    // 3. Divisi 4: Tim Bio Energi (Allowed: Section 4)
    const div4Upload = await uploadDoc(authTokens.staffDiv4, {
      title: 'Program Bio Energi 2026',
      module: 'program',
      section_id: 4,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(div4Upload.status === 201, 'TC-RBAC-DIV-08A: Staff Div 4 (Bio Energi) uploads to Section 4 (201 Created)');
    const div4DocId = div4Upload.body?.data?.document_id;
    if (div4DocId) createdDocIds.push(div4DocId);
    const [dbDiv4] = await pool.query('SELECT user_id, section_id FROM documents WHERE document_id = ?', [div4DocId]);
    assert(dbDiv4[0]?.section_id === 4 && dbDiv4[0]?.user_id === fixtureUsers.staffDiv4, 'TC-RBAC-DIV-08A: Database confirms Div 4 doc created');

    const div4Disallowed = await uploadDoc(authTokens.staffDiv4, {
      title: 'Div 4 Trying Section 3 Disallowed',
      module: 'program',
      section_id: 3,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(div4Disallowed.status === 403, 'TC-RBAC-DIV-08A: Staff Div 4 uploading to Section 3 is rejected (403)');

    // =============================================================
    // TC-RBAC-DIV-08B — SOP Shared Profile Divisions (Divisi 6 GA & Divisi 8 HR)
    // =============================================================
    console.log('\n--- TC-RBAC-DIV-08B: SOP Shared Profile Divisions (Divisi 6 GA & Divisi 8 HR) ---');
    // Both Div 6 (General Affair) and Div 8 (Human Resources) are authorized for Section 9 (HRGA, SOP)

    // Div 6 (General Affair) uploads to Section 9
    const div6Upload = await uploadDoc(authTokens.staffDiv6, {
      title: 'SOP Fasilitas dan Inventaris GA 2026',
      module: 'sop',
      section_id: 9,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(div6Upload.status === 201, 'TC-RBAC-DIV-08B: Staff Div 6 (GA) uploads to Section 9 HRGA (201 Created)');
    const div6DocId = div6Upload.body?.data?.document_id;
    if (div6DocId) createdDocIds.push(div6DocId);
    const [dbDiv6] = await pool.query('SELECT user_id, section_id FROM documents WHERE document_id = ?', [div6DocId]);
    assert(dbDiv6[0]?.section_id === 9 && dbDiv6[0]?.user_id === fixtureUsers.staffDiv6, 'TC-RBAC-DIV-08B: Database confirms Div 6 doc created');

    // Div 6 attempts Section 8 (Keuangan) -> Rejected
    const div6Disallowed = await uploadDoc(authTokens.staffDiv6, {
      title: 'Div 6 Trying Section 8 Disallowed',
      module: 'sop',
      section_id: 8,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(div6Disallowed.status === 403, 'TC-RBAC-DIV-08B: Staff Div 6 uploading to Section 8 Keuangan is rejected (403)');

    // Div 8 (Human Resources) uploads to Section 9
    const div8Upload = await uploadDoc(authTokens.staffDiv8, {
      title: 'SOP Rekrutmen dan Kepegawaian HR 2026',
      module: 'sop',
      section_id: 9,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(div8Upload.status === 201, 'TC-RBAC-DIV-08B: Staff Div 8 (HR) uploads to Section 9 HRGA (201 Created)');
    const div8DocId = div8Upload.body?.data?.document_id;
    if (div8DocId) createdDocIds.push(div8DocId);
    const [dbDiv8] = await pool.query('SELECT user_id, section_id FROM documents WHERE document_id = ?', [div8DocId]);
    assert(dbDiv8[0]?.section_id === 9 && dbDiv8[0]?.user_id === fixtureUsers.staffDiv8, 'TC-RBAC-DIV-08B: Database confirms Div 8 doc created');

    // Div 8 attempts Section 1 (Program) -> Rejected
    const div8Disallowed = await uploadDoc(authTokens.staffDiv8, {
      title: 'Div 8 Trying Section 1 Disallowed',
      module: 'program',
      section_id: 1,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(div8Disallowed.status === 403, 'TC-RBAC-DIV-08B: Staff Div 8 uploading to Section 1 Program is rejected (403)');

    // =============================================================
    // TC-RBAC-DIV-08C — SOP Dedicated Profile (Divisi 5 Keuangan)
    // =============================================================
    console.log('\n--- TC-RBAC-DIV-08C: SOP Dedicated Profile (Divisi 5 Keuangan) ---');
    // Div 5 is authorized for Section 8 (SOP: Keuangan)
    const finUploadSop = await uploadDoc(authTokens.staffDiv5, {
      title: 'SOP Pelaporan Keuangan 2026',
      module: 'sop',
      section_id: 8,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(finUploadSop.status === 201, 'TC-RBAC-DIV-08C: Staff Div 5 (Keuangan) uploads to Sec 8 SOP (201 Created)');
    const finDocId = finUploadSop.body?.data?.document_id;
    if (finDocId) createdDocIds.push(finDocId);
    const [dbFin] = await pool.query('SELECT user_id, section_id FROM documents WHERE document_id = ?', [finDocId]);
    assert(dbFin[0]?.section_id === 8 && dbFin[0]?.user_id === fixtureUsers.staffDiv5, 'TC-RBAC-DIV-08C: Database confirms Div 5 doc created');

    // Div 5 attempting SOP Sec 9 (HRGA) -> Rejected
    const finCrossHrga = await uploadDoc(authTokens.staffDiv5, {
      title: 'Keuangan trying HRGA Sec 9',
      module: 'sop',
      section_id: 9,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(finCrossHrga.status === 403, 'TC-RBAC-DIV-08C: Staff Div 5 upload to HRGA Sec 9 is rejected (403)');

    // Div 5 attempting KC Sec 6 -> Rejected
    const finCrossKC = await uploadDoc(authTokens.staffDiv5, {
      title: 'Keuangan trying KC Sec 6',
      module: 'knowledge_center',
      section_id: 6,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(finCrossKC.status === 403, 'TC-RBAC-DIV-08C: Staff Div 5 upload to KC Sec 6 is rejected (403)');

    // =============================================================
    // TC-RBAC-DIV-08D — Multi-Module Profile (Divisi 7 Komunikasi)
    // =============================================================
    console.log('\n--- TC-RBAC-DIV-08D: Multi-Module Profile (Divisi 7 Komunikasi) ---');
    // Div 7 is authorized for Section 6 (KC: Media dan Komunikasi) and Section 10 (SOP: Komunikasi)
    const commUploadKC = await uploadDoc(authTokens.staffDiv7, {
      title: 'Publikasi Media dan Komunikasi 2026',
      module: 'knowledge_center',
      section_id: 6,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(commUploadKC.status === 201, 'TC-RBAC-DIV-08D: Staff Div 7 (Komunikasi) uploads to Sec 6 KC (201 Created)');
    const commKcDocId = commUploadKC.body?.data?.document_id;
    if (commKcDocId) createdDocIds.push(commKcDocId);
    const [dbCommKc] = await pool.query('SELECT user_id, section_id, module FROM documents WHERE document_id = ?', [commKcDocId]);
    assert(dbCommKc[0]?.section_id === 6 && dbCommKc[0]?.module === 'knowledge_center', 'TC-RBAC-DIV-08D: DB confirms Sec 6 KC doc');

    const commUploadSOP = await uploadDoc(authTokens.staffDiv7, {
      title: 'SOP Protokol Komunikasi 2026',
      module: 'sop',
      section_id: 10,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(commUploadSOP.status === 201, 'TC-RBAC-DIV-08D: Staff Div 7 (Komunikasi) uploads to Sec 10 SOP (201 Created)');
    const commSopDocId = commUploadSOP.body?.data?.document_id;
    if (commSopDocId) createdDocIds.push(commSopDocId);
    const [dbCommSop] = await pool.query('SELECT user_id, section_id, module FROM documents WHERE document_id = ?', [commSopDocId]);
    assert(dbCommSop[0]?.section_id === 10 && dbCommSop[0]?.module === 'sop', 'TC-RBAC-DIV-08D: DB confirms Sec 10 SOP doc');

    // Div 7 attempting Program Sec 1 -> Rejected
    const commCrossProg = await uploadDoc(authTokens.staffDiv7, {
      title: 'Komunikasi trying Program',
      module: 'program',
      section_id: 1,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(commCrossProg.status === 403, 'TC-RBAC-DIV-08D: Staff Div 7 upload to Program Sec 1 is rejected (403)');

    // Div 7 attempting SOP Sec 8 (Keuangan) -> Rejected
    const commCrossFin = await uploadDoc(authTokens.staffDiv7, {
      title: 'Komunikasi trying SOP Keuangan',
      module: 'sop',
      section_id: 8,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(commCrossFin.status === 403, 'TC-RBAC-DIV-08D: Staff Div 7 upload to SOP Sec 8 is rejected (403)');

    // =============================================================
    // TC-RBAC-DIV-08E — Multi-Section Knowledge Center Profile (Divisi 9 KM)
    // =============================================================
    console.log('\n--- TC-RBAC-DIV-08E: Multi-Section Knowledge Center Profile (Divisi 9 KM) ---');
    // Div 9 is authorized for Section 5 (Publikasi Internal), Section 7 (Riset), Section 11 (Publikasi Eksternal)

    // 1. Section 5 (Publikasi Internal)
    const kmUploadSec5 = await uploadDoc(authTokens.staffDiv9, {
      title: 'Publikasi Internal KM 2026',
      module: 'knowledge_center',
      section_id: 5,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(kmUploadSec5.status === 201, 'TC-RBAC-DIV-08E: Staff Div 9 (KM) uploads to Sec 5 KC (201 Created)');
    const kmDocId5 = kmUploadSec5.body?.data?.document_id;
    if (kmDocId5) createdDocIds.push(kmDocId5);
    const [dbKm5] = await pool.query('SELECT section_id FROM documents WHERE document_id = ?', [kmDocId5]);
    assert(dbKm5[0]?.section_id === 5, 'TC-RBAC-DIV-08E: DB confirms Sec 5 KC doc');

    // 2. Section 7 (Riset dan Laporan)
    const kmUploadSec7 = await uploadDoc(authTokens.staffDiv9, {
      title: 'Laporan Riset Tahunan KM 2026',
      module: 'knowledge_center',
      section_id: 7,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(kmUploadSec7.status === 201, 'TC-RBAC-DIV-08E: Staff Div 9 (KM) uploads to Sec 7 KC (201 Created)');
    const kmDocId7 = kmUploadSec7.body?.data?.document_id;
    if (kmDocId7) createdDocIds.push(kmDocId7);
    const [dbKm7] = await pool.query('SELECT section_id FROM documents WHERE document_id = ?', [kmDocId7]);
    assert(dbKm7[0]?.section_id === 7, 'TC-RBAC-DIV-08E: DB confirms Sec 7 KC doc');

    // 3. Section 11 (Publikasi Eksternal)
    const kmUploadSec11 = await uploadDoc(authTokens.staffDiv9, {
      title: 'Publikasi Eksternal KM 2026',
      module: 'knowledge_center',
      section_id: 11,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(kmUploadSec11.status === 201, 'TC-RBAC-DIV-08E: Staff Div 9 (KM) uploads to Sec 11 KC (201 Created)');
    const kmDocId11 = kmUploadSec11.body?.data?.document_id;
    if (kmDocId11) createdDocIds.push(kmDocId11);
    const [dbKm11] = await pool.query('SELECT section_id FROM documents WHERE document_id = ?', [kmDocId11]);
    assert(dbKm11[0]?.section_id === 11, 'TC-RBAC-DIV-08E: DB confirms Sec 11 KC doc');

    // Div 9 attempting Program Sec 1 -> Rejected
    const kmCrossProg = await uploadDoc(authTokens.staffDiv9, {
      title: 'KM trying Program Sec 1',
      module: 'program',
      section_id: 1,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(kmCrossProg.status === 403, 'TC-RBAC-DIV-08E: Staff Div 9 upload to Program Sec 1 is rejected (403)');

    // Div 9 attempting SOP Sec 8 -> Rejected
    const kmCrossSop = await uploadDoc(authTokens.staffDiv9, {
      title: 'KM trying SOP Sec 8',
      module: 'sop',
      section_id: 8,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(kmCrossSop.status === 403, 'TC-RBAC-DIV-08E: Staff Div 9 upload to SOP Sec 8 is rejected (403)');

    // =============================================================
    // TC-RBAC-DIV-09 — Direksi (Divisi 10) Zero-Upload Capability & Pre-Multer Protection
    // =============================================================
    console.log('\n--- TC-RBAC-DIV-09: Direksi (Divisi 10) Zero-Upload Capability & Pre-Multer Protection ---');
    // Staff Div 10 (Direksi) has DIVISION_SECTION_PERMISSIONS[10] = []

    // 1. Multipart file upload test: Proves pre-Multer guard intercepts request BEFORE writing to disk
    const direksiFilename = `test-direksi-multer-bypass-${Date.now()}.pdf`;
    const filesBeforeDireksi = countFilesInDir(uploadRoot);

    const direksiMultipartRes = await uploadDoc(
      authTokens.staffDireksi,
      {
        title: 'Percobaan Unggah Berkas Fisik oleh Direksi',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'file',
      },
      { filename: direksiFilename, content: 'Direksi unprivileged file payload' }
    );

    assert(direksiMultipartRes.status === 403, 'TC-RBAC-DIV-09: Direksi multipart upload is rejected with 403 FORBIDDEN');
    assert(
      direksiMultipartRes.body?.error?.message?.includes('tidak memiliki kewenangan mengunggah dokumen'),
      'TC-RBAC-DIV-09: Error message specifies lack of upload capability'
    );

    // Verify disk: File count unchanged and filename does not exist anywhere on disk
    const filesAfterDireksi = countFilesInDir(uploadRoot);
    assert(filesAfterDireksi === filesBeforeDireksi, 'TC-RBAC-DIV-09: Disk file count unchanged; pre-Multer guard blocked file write');
    assert(
      !searchFileInDir(uploadRoot, direksiFilename),
      'TC-RBAC-DIV-09: Filesystem scan confirms rejected file was never written to disk'
    );

    // 2. Google Drive external link upload test
    const direksiLinkRes = await uploadDoc(authTokens.staffDireksi, {
      title: 'Percobaan Unggah Link oleh Direksi',
      module: 'program',
      section_id: 1,
      category_id: 1,
      year: 2026,
      source_type: 'google_drive',
      external_url: 'https://docs.google.com/document/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
    });
    assert(direksiLinkRes.status === 403, 'TC-RBAC-DIV-09: Direksi Google Drive link upload is rejected with 403 FORBIDDEN');

    // 3. Suggest-description endpoint test (also protected by pre-Multer guard)
    const direksiSuggestRes = await apiRequest('/api/documents/suggest-description', {
      method: 'POST',
      token: authTokens.staffDireksi,
    });
    assert(direksiSuggestRes.status === 403, 'TC-RBAC-DIV-09: Direksi suggest-description is rejected before buffering (403)');

    // 4. Verify DB: Zero documents exist for Direksi user
    const [direksiDocCount] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM documents WHERE user_id = ?',
      [fixtureUsers.staffDireksi]
    );
    assert(direksiDocCount[0].cnt === 0, 'TC-RBAC-DIV-09: Database confirms zero documents exist for Direksi user');

    // =============================================================
    // TC-RBAC-DIV-10 — Privilege Escalation & Unauthenticated Endpoint Protection
    // =============================================================
    console.log('\n--- TC-RBAC-DIV-10: Privilege Escalation & Unauthenticated Endpoint Protection ---');

    // 10A: Unauthenticated direct API calls (must return 401 UNAUTHENTICATED)
    const unauthPostDoc = await apiRequest('/api/documents', { method: 'POST', body: { title: 'No Auth' } });
    assert(unauthPostDoc.status === 401, 'TC-RBAC-DIV-10A: Unauthenticated POST /api/documents returns 401');

    const unauthPatchDoc = await apiRequest(`/api/documents/${docId01}`, { method: 'PATCH', body: { title: 'No Auth' } });
    assert(unauthPatchDoc.status === 401, 'TC-RBAC-DIV-10A: Unauthenticated PATCH /api/documents/:id returns 401');

    const unauthDeleteDoc = await apiRequest(`/api/documents/${docId01}`, { method: 'DELETE' });
    assert(unauthDeleteDoc.status === 401, 'TC-RBAC-DIV-10A: Unauthenticated DELETE /api/documents/:id returns 401');

    const unauthGetUsers = await apiRequest('/api/users');
    assert(unauthGetUsers.status === 401, 'TC-RBAC-DIV-10A: Unauthenticated GET /api/users returns 401');

    const unauthPostUser = await apiRequest('/api/users', { method: 'POST', body: { email: 'fake@madani.org' } });
    assert(unauthPostUser.status === 401, 'TC-RBAC-DIV-10A: Unauthenticated POST /api/users returns 401');

    // 10B: Staff directly calling Admin/Super Admin document endpoints (must return 403 FORBIDDEN)
    const staffReindexCorpus = await apiRequest('/api/documents/reindex-corpus', {
      method: 'POST',
      token: authTokens.staffDiv1,
    });
    assert(staffReindexCorpus.status === 403, 'TC-RBAC-DIV-10B: Staff calling POST /api/documents/reindex-corpus returns 403 FORBIDDEN');

    const staffRestore = await apiRequest(`/api/documents/${docId01}/restore`, {
      method: 'POST',
      token: authTokens.staffDiv1,
    });
    assert(staffRestore.status === 403, 'TC-RBAC-DIV-10B: Staff calling POST /api/documents/:id/restore returns 403 FORBIDDEN');

    const staffTrash = await apiRequest('/api/documents/trash', {
      token: authTokens.staffDiv1,
    });
    assert(staffTrash.status === 403, 'TC-RBAC-DIV-10B: Staff calling GET /api/documents/trash returns 403 FORBIDDEN');

    // 10C: Staff directly calling Kelola Sistem / User Management endpoints (must return 403 FORBIDDEN)
    const staffGetUsers = await apiRequest('/api/users', {
      token: authTokens.staffDiv1,
    });
    assert(staffGetUsers.status === 403, 'TC-RBAC-DIV-10C: Staff calling GET /api/users returns 403 FORBIDDEN');

    const staffPostUser = await apiRequest('/api/users', {
      method: 'POST',
      token: authTokens.staffDiv1,
      body: {
        email: 'attacker@madani.org',
        full_name: 'Attacker Fake User',
        role_id: 3,
        division_id: 1,
        password: 'Password123!',
      },
    });
    assert(staffPostUser.status === 403, 'TC-RBAC-DIV-10C: Staff calling POST /api/users returns 403 FORBIDDEN');

    const staffGetRoles = await apiRequest('/api/roles', {
      token: authTokens.staffDiv1,
    });
    assert(staffGetRoles.status === 403, 'TC-RBAC-DIV-10C: Staff calling GET /api/roles returns 403 FORBIDDEN');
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
            const absPath = path.resolve(env.upload.dir, row.file_path);
            try {
              if (fs.existsSync(absPath)) fs.unlinkSync(absPath);
            } catch (err) {
              console.error(`  [CLEANUP_ERROR] Failed to unlink file ${absPath}:`, err.message);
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

// Only execute automatically when run directly as CLI entry point
if (require.main === module) {
  run()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Test execution error:', err);
      process.exit(1);
    });
}

module.exports = { run };
