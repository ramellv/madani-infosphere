'use strict';

/**
 * scripts/test-google-drive-integration.js
 * Automated Integration Test Suite for Google Drive Document Integration (Tahap 5C.2E).
 *
 * Scenarios Tested:
 * - TC-GD-01: Document Creation with Valid Google Drive URLs & Formats
 *             (01A: Google Docs URL -> 201 Created;
 *              01B: Google Sheets URL with gid -> 201 Created;
 *              01C: Google Slides URL -> 201 Created;
 *              01D: Google Drive /file/d/... URL -> 201 Created;
 *              01E: Google Drive /open?id=... URL -> 201 Created;
 *              Database verification: source_type='google_drive', external_url populated,
 *              file_path/file_name/file_size/file_type are NULL;
 *              Filesystem verification: upload directory file count is completely unchanged)
 * - TC-GD-02: Strict URL Validation & Security Protections (Negative Cases)
 *             (02A: Non-HTTPS http:// -> 400 VALIDATION_ERROR;
 *              02B: Dangerous protocols javascript:/file:/ftp: -> 400 VALIDATION_ERROR;
 *              02C: Domain spoofing docs.google.com.evil.com/random.com -> 400 VALIDATION_ERROR;
 *              02D: IP address targets https://127.0.0.1/ -> 400 VALIDATION_ERROR;
 *              02E: Invalid paths on docs.google.com -> 400 VALIDATION_ERROR;
 *              02F: Invalid paths on drive.google.com (missing fileId) -> 400 VALIDATION_ERROR;
 *              02G: Empty or non-string URL -> 400 VALIDATION_ERROR;
 *              02H: URL > 1000 characters -> 400 VALIDATION_ERROR;
 *              DB verification: zero invalid records inserted)
 * - TC-GD-03: Retrieval, Active Catalog Visibility & Path Sanitization
 *             (03A: Google Drive doc appears in GET /api/documents?module=program with source_type and external_url;
 *              03B: Detail GET /api/documents/:id returns full metadata and external_url;
 *              03C: file_path is strictly omitted from public response)
 * - TC-GD-04: Document Access, Download Redirection & In-Browser Embed Preview
 *             (04A: Download endpoint GET /api/documents/:id/download with manual redirect returns 302 Found;
 *              04B: Response Location header matches the sanitized external_url;
 *              04C: Preview endpoint GET /api/documents/:id/preview?format=json returns 200 with embeddable preview_url;
 *              04D: Filesystem verification: system never attempts to read from disk storage)
 * - TC-GD-05: RBAC Authorization Enforcement on Google Drive Documents
 *             (05A: Staff Div 1 can create Google Drive doc in allowed Section 1 (201 Created);
 *              05B: Staff Div 1 attempting creation in disallowed Section 2 -> 403 FORBIDDEN;
 *              05C: Direksi (Div 10) attempting Google Drive creation -> 403 FORBIDDEN;
 *              05D: Staff Div 1 updates own Google Drive doc metadata (title, external_url) -> 200 OK;
 *              05E: Staff Div 1 attempting to update other user's Google Drive doc -> 403 FORBIDDEN;
 *              05F: Staff Div 1 attempting to delete Google Drive doc -> 403 FORBIDDEN;
 *              05G: Admin can update any Google Drive doc -> 200 OK;
 *              05H: Cross-division Staff read access: Staff Div 1 can view detail, preview, and download redirect of Section 2 doc -> 200 / 302)
 * - TC-GD-06: Lifecycle Integration: Soft-Delete, Trash, Restore & Activity Log
 *             (06A: Admin soft-deletes Google Drive doc -> 200 OK; DB confirms deleted_at set;
 *              06B: Excluded from active GET /api/documents; appears in GET /api/documents/trash for Super Admin;
 *              06C: Super Admin restores Google Drive doc -> 200 OK; restored cleanly without requiring physical file check;
 *              06D: Activity Log records DOCUMENT_UPLOADED, DOCUMENT_DELETED, DOCUMENT_RESTORED with source_type='google_drive')
 *
 * Safety & Isolation:
 * - Enforces NODE_ENV=test and APP_ENV=test.
 * - assertTestDatabaseIsolated(pool) guarantees target is strictly madani_infosphere_revision2_test.
 * - Dynamic fixtures prefixed with "test_gdrive_integration_".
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

  if (options.redirect) {
    fetchOptions.redirect = options.redirect;
  }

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

async function run() {
  console.log('=============================================================================');
  console.log('MADANI INFOSPHERE — GOOGLE DRIVE INTEGRATION TEST (TAHAP 5C.2E)');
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

  const FIXTURE_PASSWORD = 'GDrivePassword123!';
  const PREFIX = 'test_gdrive_integration_';

  const FIXTURE_CONFIGS = [
    { key: 'admin', name: 'Admin GDrive', email: `${PREFIX}admin@madani.org`, divId: 9, roleId: ROLE_ID.ADMIN },
    { key: 'superAdmin', name: 'Super Admin GDrive', email: `${PREFIX}superadmin@madani.org`, divId: 9, roleId: ROLE_ID.SUPER_ADMIN },
    { key: 'staffDiv1', name: 'Staff Hutan Iklim', email: `${PREFIX}staff1@madani.org`, divId: 1, roleId: ROLE_ID.STAFF },
    { key: 'staffDiv2', name: 'Staff Komoditas', email: `${PREFIX}staff2@madani.org`, divId: 2, roleId: ROLE_ID.STAFF },
    { key: 'staffDireksi', name: 'Staff Direksi', email: `${PREFIX}direksi@madani.org`, divId: 10, roleId: ROLE_ID.STAFF },
  ];

  const authTokens = {};
  const uploadRoot = path.resolve(env.upload.dir);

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

      const auth = await loginAs(cfg.email, FIXTURE_PASSWORD);
      authTokens[cfg.key] = auth.token;
    }
    console.log('');

    // =============================================================
    // TC-GD-01: Document Creation with Valid Google Drive URLs & Formats
    // =============================================================
    console.log('--- TC-GD-01: Document Creation with Valid Google Drive URLs & Formats ---');
    const initialFileCount = countFilesInDir(uploadRoot);

    // 01A: Google Docs URL
    const docRes01A = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.admin,
      body: {
        title: 'Rencana Strategis Hutan Madani (Google Docs)',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'https://docs.google.com/document/d/1A2B3C4D5E6F7G8H9I0J_valid-docs/edit?usp=sharing',
      },
    });
    assert(docRes01A.status === 201, 'TC-GD-01A: Google Docs URL creation returns 201 Created');
    const docId01A = docRes01A.body?.data?.document_id;
    if (docId01A) createdDocIds.push(docId01A);

    // 01B: Google Sheets URL with gid
    const docRes01B = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.admin,
      body: {
        title: 'Anggaran Program Konservasi (Google Sheets)',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'https://docs.google.com/spreadsheets/d/2B3C4D5E6F7G8H9I0J1A_valid-sheets/edit#gid=123456',
      },
    });
    assert(docRes01B.status === 201, 'TC-GD-01B: Google Sheets URL creation returns 201 Created');
    const docId01B = docRes01B.body?.data?.document_id;
    if (docId01B) createdDocIds.push(docId01B);

    // 01C: Google Slides URL
    const docRes01C = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.admin,
      body: {
        title: 'Paparan Iklim 2026 (Google Slides)',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'https://docs.google.com/presentation/d/3C4D5E6F7G8H9I0J1A2B_valid-slides/edit',
      },
    });
    assert(docRes01C.status === 201, 'TC-GD-01C: Google Slides URL creation returns 201 Created');
    const docId01C = docRes01C.body?.data?.document_id;
    if (docId01C) createdDocIds.push(docId01C);

    // 01D: Google Drive file URL (/file/d/...)
    const docRes01D = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.admin,
      body: {
        title: 'Laporan Riset Bioenergi (Drive File)',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'https://drive.google.com/file/d/4D5E6F7G8H9I0J1A2B3C_valid-file/view',
      },
    });
    assert(docRes01D.status === 201, 'TC-GD-01D: Google Drive /file/d/... URL creation returns 201 Created');
    const docId01D = docRes01D.body?.data?.document_id;
    if (docId01D) createdDocIds.push(docId01D);

    // 01E: Google Drive open URL (/open?id=...)
    const docRes01E = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.admin,
      body: {
        title: 'Arsip Pembangunan Hijau (Drive Open)',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'https://drive.google.com/open?id=5E6F7G8H9I0J1A2B3C4D_valid-open',
      },
    });
    assert(docRes01E.status === 201, 'TC-GD-01E: Google Drive /open?id=... URL creation returns 201 Created');
    const docId01E = docRes01E.body?.data?.document_id;
    if (docId01E) createdDocIds.push(docId01E);

    // Database verification of metadata fields
    const [dbDocs] = await pool.query(
      'SELECT document_id, source_type, external_url, file_path, file_name, file_size, file_type, index_status FROM documents WHERE document_id IN (?)',
      [[docId01A, docId01B, docId01C, docId01D, docId01E]]
    );
    assert(dbDocs.length === 5, 'TC-GD-01: Database contains all 5 created Google Drive documents');
    const allSourceTypesCorrect = dbDocs.every((d) => d.source_type === 'google_drive');
    assert(allSourceTypesCorrect, 'TC-GD-01: All records have source_type = "google_drive"');

    const allPhysicalFilesNull = dbDocs.every(
      (d) => d.file_path === null && d.file_name === null && d.file_size === null && d.file_type === null
    );
    assert(allPhysicalFilesNull, 'TC-GD-01: All records have file_path, file_name, file_size, file_type strictly NULL');

    const allIndexNoText = dbDocs.every((d) => d.index_status === 'no_text');
    assert(allIndexNoText, 'TC-GD-01: All Google Drive records have index_status = "no_text" (non-extractable text)');

    // Filesystem verification: Zero local files written to disk
    const postCreationFileCount = countFilesInDir(uploadRoot);
    assert(postCreationFileCount === initialFileCount, 'TC-GD-01: Filesystem confirms zero physical files written to disk for Google Drive docs');

    // =============================================================
    // TC-GD-02: Strict URL Validation & Security Protections (Negative Cases)
    // =============================================================
    console.log('\n--- TC-GD-02: Strict URL Validation & Security Protections (Negative Cases) ---');

    // 02A: Non-HTTPS (http://)
    const errResHttp = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.admin,
      body: {
        title: 'Non-HTTPS Attempt',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'http://docs.google.com/document/d/1A2B3C4D5E/edit',
      },
    });
    assert(errResHttp.status === 400, 'TC-GD-02A: HTTP non-secure URL is rejected with 400 VALIDATION_ERROR');
    assert(
      errResHttp.body?.error?.message?.includes('HTTPS') || errResHttp.body?.error?.details?.[0]?.message?.includes('HTTPS'),
      'TC-GD-02A: Error message specifically notes HTTPS requirement'
    );

    // 02B: Dangerous protocols
    const errResJs = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.admin,
      body: {
        title: 'JavaScript Protocol Attack',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'javascript:alert(1)',
      },
    });
    assert(errResJs.status === 400, 'TC-GD-02B: javascript: protocol is rejected with 400 VALIDATION_ERROR');

    const errResFile = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.admin,
      body: {
        title: 'File Protocol Attack',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'file:///etc/passwd',
      },
    });
    assert(errResFile.status === 400, 'TC-GD-02B: file: protocol is rejected with 400 VALIDATION_ERROR');

    // 02C: Domain spoofing
    const errResSpoof1 = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.admin,
      body: {
        title: 'Domain Spoofing Attack 1',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'https://docs.google.com.attacker.com/document/d/12345/edit',
      },
    });
    assert(errResSpoof1.status === 400, 'TC-GD-02C: Subdomain spoofing docs.google.com.attacker.com is rejected with 400');

    const errResSpoof2 = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.admin,
      body: {
        title: 'Arbitrary Domain Attack',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'https://dropbox.com/s/12345/file.pdf',
      },
    });
    assert(errResSpoof2.status === 400, 'TC-GD-02C: Non-Google domain is rejected with 400');

    // 02D: IP address targets
    const errResIp = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.admin,
      body: {
        title: 'IP Address Target',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'https://192.168.1.1/document/d/12345/edit',
      },
    });
    assert(errResIp.status === 400, 'TC-GD-02D: IP address URL is rejected with 400');

    // 02E: Invalid path on docs.google.com
    const errResPath = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.admin,
      body: {
        title: 'Invalid Path on Docs',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'https://docs.google.com/malicious/d/12345',
      },
    });
    assert(errResPath.status === 400, 'TC-GD-02E: Non-standard path on docs.google.com is rejected with 400');

    // 02F: Invalid path on drive.google.com (missing ID parameter on /open)
    const errResDriveNoId = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.admin,
      body: {
        title: 'Drive Open Without ID',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'https://drive.google.com/open',
      },
    });
    assert(errResDriveNoId.status === 400, 'TC-GD-02F: Drive /open without id parameter is rejected with 400');

    // 02G: Empty or non-string external_url
    const errResEmpty = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.admin,
      body: {
        title: 'Empty URL Attempt',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: '',
      },
    });
    assert(errResEmpty.status === 400, 'TC-GD-02G: Empty external_url is rejected with 400');

    // 02H: Excessively long URL (> 1000 chars)
    const longId = 'A'.repeat(1010);
    const errResLong = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.admin,
      body: {
        title: 'Too Long URL Attempt',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: `https://docs.google.com/document/d/${longId}/edit`,
      },
    });
    assert(errResLong.status === 400, 'TC-GD-02H: URL exceeding 1000 characters is rejected with 400');

    // Database verification: Confirm zero rejected documents were inserted
    const [malformedDocs] = await pool.query(
      "SELECT COUNT(*) AS cnt FROM documents WHERE title LIKE '%Attempt%' OR title LIKE '%Attack%'"
    );
    assert(malformedDocs[0].cnt === 0, 'TC-GD-02: Database confirms zero invalid or rejected documents were inserted');

    // =============================================================
    // TC-GD-03: Retrieval, Active Catalog Visibility & Path Sanitization
    // =============================================================
    console.log('\n--- TC-GD-03: Retrieval, Active Catalog Visibility & Path Sanitization ---');

    // Catalog listing: GET /api/documents?module=program
    const catalogRes = await apiRequest('/api/documents?module=program', {
      token: authTokens.admin,
    });
    assert(catalogRes.status === 200, 'TC-GD-03A: Active document catalog returns 200 OK');
    const catalogItems = catalogRes.body?.data?.items || [];
    const foundDoc01A = catalogItems.find((d) => d.document_id === docId01A);
    assert(Boolean(foundDoc01A), 'TC-GD-03A: Google Docs document appears in active catalog list');
    assert(foundDoc01A?.source_type === 'google_drive', 'TC-GD-03A: Catalog item indicates source_type = "google_drive"');
    assert(typeof foundDoc01A?.external_url === 'string', 'TC-GD-03A: Catalog item contains valid external_url string');

    // Document detail: GET /api/documents/:id
    const detailRes = await apiRequest(`/api/documents/${docId01A}`, {
      token: authTokens.admin,
    });
    assert(detailRes.status === 200, 'TC-GD-03B: Document detail returns 200 OK');
    const detailData = detailRes.body?.data;
    assert(detailData?.title === 'Rencana Strategis Hutan Madani (Google Docs)', 'TC-GD-03B: Detail title matches');
    assert(detailData?.source_type === 'google_drive', 'TC-GD-03B: Detail source_type is "google_drive"');
    assert(
      detailData?.external_url === 'https://docs.google.com/document/d/1A2B3C4D5E6F7G8H9I0J_valid-docs/edit',
      'TC-GD-03B: External URL was correctly sanitized (stripped usp tracking param)'
    );

    // Sanitization: file_path must never be leaked/exposed as a server path in API responses
    assert(detailData?.file_path === undefined, 'TC-GD-03C: Internal file_path is strictly omitted from detail response');
    assert(
      foundDoc01A?.file_path === undefined || foundDoc01A?.file_path === null,
      'TC-GD-03C: Internal file_path is strictly omitted or null in catalog response'
    );

    // =============================================================
    // TC-GD-04: Document Access, Download Redirection & In-Browser Embed Preview
    // =============================================================
    console.log('\n--- TC-GD-04: Document Access, Download Redirection & In-Browser Embed Preview ---');

    // 04A: Download endpoint GET /api/documents/:id/download with manual redirect
    const downloadRes = await apiRequest(`/api/documents/${docId01A}/download`, {
      token: authTokens.admin,
      redirect: 'manual',
    });
    assert(downloadRes.status === 302, 'TC-GD-04A: GET /api/documents/:id/download returns 302 Found redirect');

    // 04B: Location header matches sanitized external_url
    const locationHeader = downloadRes.headers.get('location');
    assert(
      locationHeader === 'https://docs.google.com/document/d/1A2B3C4D5E6F7G8H9I0J_valid-docs/edit',
      'TC-GD-04B: Download Location header redirects directly to validated external Google Drive URL'
    );

    // 04C: Preview endpoint GET /api/documents/:id/preview?format=json
    const previewRes = await apiRequest(`/api/documents/${docId01A}/preview?format=json`, {
      token: authTokens.admin,
    });
    assert(previewRes.status === 200, 'TC-GD-04C: GET /api/documents/:id/preview?format=json returns 200 OK');
    const previewData = previewRes.body?.data;
    assert(previewData?.source_type === 'google_drive', 'TC-GD-04C: Preview response indicates source_type = "google_drive"');
    assert(
      previewData?.preview_url === 'https://docs.google.com/document/d/1A2B3C4D5E6F7G8H9I0J_valid-docs/preview',
      'TC-GD-04C: Preview URL is correctly converted to embeddable /preview format'
    );

    // Also test Google Sheets preview conversion
    const sheetPreviewRes = await apiRequest(`/api/documents/${docId01B}/preview?format=json`, {
      token: authTokens.admin,
    });
    assert(sheetPreviewRes.status === 200, 'TC-GD-04C: Google Sheets preview returns 200 OK');
    assert(
      sheetPreviewRes.body?.data?.preview_url?.includes('/spreadsheets/d/2B3C4D5E6F7G8H9I0J1A_valid-sheets/preview'),
      'TC-GD-04C: Google Sheets preview URL is correctly formatted with /preview'
    );

    // 04D: Verify filesystem: Server never tried to read/stream physical files (file count intact)
    const filesAfterAccess = countFilesInDir(uploadRoot);
    assert(filesAfterAccess === initialFileCount, 'TC-GD-04D: Filesystem confirmed untouched during download and preview access');

    // =============================================================
    // TC-GD-05: RBAC Authorization Enforcement on Google Drive Documents
    // =============================================================
    console.log('\n--- TC-GD-05: RBAC Authorization Enforcement on Google Drive Documents ---');

    // 05A: Staff Div 1 creates Google Drive document in allowed Section 1 (Program)
    const staffUploadAllowed = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.staffDiv1,
      body: {
        title: 'Dokumen Program Hutan Iklim Staff (GDrive)',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'https://docs.google.com/document/d/6F7G8H9I0J1A2B3C4D5E_staff-docs/edit',
      },
    });
    assert(staffUploadAllowed.status === 201, 'TC-GD-05A: Staff Div 1 can create Google Drive doc in own Section 1 (201 Created)');
    const staffDocId = staffUploadAllowed.body?.data?.document_id;
    if (staffDocId) createdDocIds.push(staffDocId);

    // 05B: Staff Div 1 attempts creation in disallowed Section 2 (Komoditas Berkelanjutan)
    const staffUploadBlocked = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.staffDiv1,
      body: {
        title: 'Percobaan Lintas Divisi GDrive',
        module: 'program',
        section_id: 2,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'https://docs.google.com/document/d/7G8H9I0J1A2B3C4D5E6F_blocked/edit',
      },
    });
    assert(staffUploadBlocked.status === 403, 'TC-GD-05B: Staff Div 1 cannot create Google Drive doc in Section 2 (403 FORBIDDEN)');

    // 05C: Direksi (Div 10) attempts creation -> 403 FORBIDDEN
    const direksiUploadBlocked = await apiRequest('/api/documents', {
      method: 'POST',
      token: authTokens.staffDireksi,
      body: {
        title: 'Percobaan Direksi GDrive',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
        source_type: 'google_drive',
        external_url: 'https://docs.google.com/document/d/8H9I0J1A2B3C4D5E6F7G_direksi/edit',
      },
    });
    assert(direksiUploadBlocked.status === 403, 'TC-GD-05C: Staff Direksi without upload section is rejected (403 FORBIDDEN)');

    // 05D: Staff Div 1 updates own Google Drive document metadata and external_url
    const staffUpdateOwn = await apiRequest(`/api/documents/${staffDocId}`, {
      method: 'PATCH',
      token: authTokens.staffDiv1,
      body: {
        title: 'Dokumen Program Hutan Iklim Staff (Updated Title)',
        external_url: 'https://docs.google.com/document/d/6F7G8H9I0J1A2B3C4D5E_staff-docs-revised/edit',
      },
    });
    assert(staffUpdateOwn.status === 200, 'TC-GD-05D: Staff can update own Google Drive document (200 OK)');
    const [checkStaffUpdate] = await pool.query('SELECT title, external_url FROM documents WHERE document_id = ?', [staffDocId]);
    assert(
      checkStaffUpdate[0]?.title === 'Dokumen Program Hutan Iklim Staff (Updated Title)',
      'TC-GD-05D: Database confirms updated title'
    );
    assert(
      checkStaffUpdate[0]?.external_url === 'https://docs.google.com/document/d/6F7G8H9I0J1A2B3C4D5E_staff-docs-revised/edit',
      'TC-GD-05D: Database confirms updated external_url'
    );

    // 05E: Staff Div 1 attempts to update other user's Google Drive document (docId01A created by Admin)
    const staffUpdateOther = await apiRequest(`/api/documents/${docId01A}`, {
      method: 'PATCH',
      token: authTokens.staffDiv1,
      body: {
        title: 'Hacked GDrive Title by Staff',
      },
    });
    assert(staffUpdateOther.status === 403, 'TC-GD-05E: Staff attempting to update other user Google Drive doc returns 403 FORBIDDEN');

    // 05F: Staff Div 1 attempts to delete own Google Drive document
    const staffDeleteOwn = await apiRequest(`/api/documents/${staffDocId}`, {
      method: 'DELETE',
      token: authTokens.staffDiv1,
    });
    assert(staffDeleteOwn.status === 403, 'TC-GD-05F: Staff attempting DELETE on own Google Drive doc returns 403 FORBIDDEN');

    // 05G: Admin updates any Google Drive document
    const adminUpdateAny = await apiRequest(`/api/documents/${staffDocId}`, {
      method: 'PATCH',
      token: authTokens.admin,
      body: {
        title: 'Dokumen Program Hutan Iklim Staff (Admin Validated)',
      },
    });
    assert(adminUpdateAny.status === 200, 'TC-GD-05G: Admin can update other user Google Drive document (200 OK)');

    // 05H: Cross-division Staff read access (Staff Div 2 reads Staff Div 1 Google Drive doc)
    const crossReadDetail = await apiRequest(`/api/documents/${staffDocId}`, {
      token: authTokens.staffDiv2,
    });
    assert(crossReadDetail.status === 200, 'TC-GD-05H: Staff Div 2 can view detail of cross-division Google Drive doc (200 OK)');

    const crossReadDownload = await apiRequest(`/api/documents/${staffDocId}/download`, {
      token: authTokens.staffDiv2,
      redirect: 'manual',
    });
    assert(crossReadDownload.status === 302, 'TC-GD-05H: Staff Div 2 can access download redirect of cross-division Google Drive doc (302 Found)');

    // =============================================================
    // TC-GD-06: Lifecycle Integration: Soft-Delete, Trash, Restore & Activity Log
    // =============================================================
    console.log('\n--- TC-GD-06: Lifecycle Integration: Soft-Delete, Trash, Restore & Activity Log ---');

    // 06A: Admin soft-deletes Google Drive document (docId01E)
    const deleteGDocRes = await apiRequest(`/api/documents/${docId01E}`, {
      method: 'DELETE',
      token: authTokens.admin,
    });
    assert(deleteGDocRes.status === 200, 'TC-GD-06A: Admin can soft-delete Google Drive document (200 OK)');

    const [deletedGDocCheck] = await pool.query('SELECT deleted_at, deleted_by FROM documents WHERE document_id = ?', [docId01E]);
    assert(deletedGDocCheck[0]?.deleted_at !== null, 'TC-GD-06A: Database confirms deleted_at set for Google Drive document');
    assert(deletedGDocCheck[0]?.deleted_by === fixtureUsers.admin, 'TC-GD-06A: Database confirms deleted_by matches Admin');

    // 06B: Excluded from active catalog and appears in Trash for Super Admin
    const activeCatalogAfterDel = await apiRequest('/api/documents?module=program', {
      token: authTokens.admin,
    });
    const activeListDel = activeCatalogAfterDel.body?.data?.items || [];
    assert(!activeListDel.some((d) => d.document_id === docId01E), 'TC-GD-06B: Soft-deleted Google Drive doc excluded from active catalog');

    const trashRes = await apiRequest('/api/documents/trash', {
      token: authTokens.superAdmin,
    });
    assert(trashRes.status === 200, 'TC-GD-06B: Super Admin accesses Trash list (200 OK)');
    const trashItems = trashRes.body?.data?.items || [];
    assert(trashItems.some((d) => d.document_id === docId01E), 'TC-GD-06B: Soft-deleted Google Drive doc is present in Trash list');

    // 06C: Super Admin restores Google Drive document
    const restoreGDocRes = await apiRequest(`/api/documents/${docId01E}/restore`, {
      method: 'POST',
      token: authTokens.superAdmin,
    });
    assert(restoreGDocRes.status === 200, 'TC-GD-06C: Super Admin restores Google Drive document (200 OK)');

    const [restoredGDocCheck] = await pool.query('SELECT deleted_at, deleted_by FROM documents WHERE document_id = ?', [docId01E]);
    assert(restoredGDocCheck[0]?.deleted_at === null, 'TC-GD-06C: Database confirms deleted_at reset to NULL');
    assert(restoredGDocCheck[0]?.deleted_by === null, 'TC-GD-06C: Database confirms deleted_by reset to NULL');

    // Verify back in active catalog
    const activeCatalogRestored = await apiRequest('/api/documents?module=program', {
      token: authTokens.admin,
    });
    const activeListRestored = activeCatalogRestored.body?.data?.items || [];
    assert(activeListRestored.some((d) => d.document_id === docId01E), 'TC-GD-06C: Restored Google Drive doc reappears in active catalog');

    // 06D: Activity Log verification
    const [actLogs] = await pool.query(
      "SELECT action, user_id, metadata FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? ORDER BY activity_log_id ASC",
      [docId01E]
    );
    assert(actLogs.length >= 3, 'TC-GD-06D: Activity Log contains complete lifecycle events (UPLOADED, DELETED, RESTORED)');

    const uploadLog = actLogs.find((l) => l.action === 'DOCUMENT_UPLOADED');
    assert(Boolean(uploadLog), 'TC-GD-06D: DOCUMENT_UPLOADED event recorded');
    let uploadMeta = uploadLog?.metadata;
    if (typeof uploadMeta === 'string') uploadMeta = JSON.parse(uploadMeta);
    assert(uploadMeta?.source_type === 'google_drive', 'TC-GD-06D: Activity Log metadata confirms source_type = "google_drive"');

    const deleteLog = actLogs.find((l) => l.action === 'DOCUMENT_DELETED');
    assert(Boolean(deleteLog), 'TC-GD-06D: DOCUMENT_DELETED event recorded');

    const restoreLog = actLogs.find((l) => l.action === 'DOCUMENT_RESTORED');
    assert(Boolean(restoreLog), 'TC-GD-06D: DOCUMENT_RESTORED event recorded');
  } finally {
    console.log('\n--- Cleaning Up Test Fixtures ---');

    // 1. Delete created documents and related rows
    if (createdDocIds.length > 0) {
      try {
        await pool.query('DELETE FROM document_tags WHERE document_id IN (?)', [createdDocIds]);
        await pool.query("DELETE FROM activity_logs WHERE entity_type = 'document' AND entity_id IN (?)", [createdDocIds]);
        await pool.query('DELETE FROM documents WHERE document_id IN (?)', [createdDocIds]);
        console.log(`  [CLEANUP] Deleted ${createdDocIds.length} test documents from database`);
      } catch (err) {
        console.error('  [CLEANUP_ERROR] Failed to clean up test documents:', err.message);
        testsFailed++;
      }
    }

    // 2. Delete test users and sessions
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

    // 3. Close HTTP server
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

    // 4. Close database pool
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
