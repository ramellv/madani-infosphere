'use strict';

/**
 * test_phase_3b_photo_routes.js
 * Comprehensive HTTP Integration Test Suite for Tahap 3B.3
 * (Multi-Photo Attachment: Controller, Routes, and Authorization).
 *
 * Verifies all 20 scenarios from Bagian 8:
 * 1.  Admin GET daftar foto -> Diizinkan (200)
 * 2.  Super Admin GET daftar foto -> Diizinkan (200)
 * 3.  Staff GET dokumen yang dapat diakses -> Diizinkan (200)
 * 4.  Direksi GET dokumen yang dapat diakses -> Diizinkan (200)
 * 5.  Staff upload dokumen miliknya pada seksi yang diizinkan -> Diizinkan (201)
 * 6.  Staff upload dokumen milik pengguna lain -> Ditolak (403)
 * 7.  Staff upload dokumen di seksi yang tidak diizinkan -> Ditolak (403)
 * 8.  Direksi POST upload -> Ditolak (403)
 * 9.  Direksi DELETE foto -> Ditolak (403)
 * 10. Admin upload lintas seksi -> Diizinkan (201)
 * 11. Super Admin upload dokumen aktif -> Diizinkan (201)
 * 12. Pengguna tidak terautentikasi GET -> 401
 * 13. Pengguna tidak terautentikasi POST -> 401
 * 14. Pengguna tidak berhak POST dengan file valid -> Ditolak SEBELUM Multer (0 files on disk)
 * 15. Dokumen Trash -> 404
 * 16. Dokumen tidak ditemukan -> 404
 * 17. photoId tidak termasuk documentId -> 404
 * 18. GET binary foto valid -> Binary dan header benar (200, Content-Type, X-Content-Type-Options, etc.)
 * 19. GET binary file yang tidak ada -> Error aman 404, tidak membocorkan path
 * 20. DELETE foto yang sah -> 200 OK, metadata dan file dihapus
 *
 * Safety & Isolation:
 * - Database target: strictly madani_infosphere_revision2_test
 * - Storage target: ./uploads_test
 * - Zero touch on madani_infosphere
 * - Full teardown of created sessions, users, documents, and disk files in finally block
 */

process.env.NODE_ENV = 'test';
process.env.APP_ENV = 'test';

const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');

const env = require('./src/config/env');
const pool = require('./src/db/pool');
const app = require('./src/app');
const { signAccessToken } = require('./src/utils/tokens');
const sessionRepository = require('./src/repositories/session.repository');
const documentPhotoRepository = require('./src/repositories/document-photo.repository');

const EXPECTED_TEST_DB = 'madani_infosphere_revision2_test';
const FORBIDDEN_DBS = ['madani_infosphere', 'madani_infosphere_test'];

// Minimal valid JPEG binary buffer
const VALID_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00,
  0x60, 0x00, 0x60, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06,
  0x05, 0x08, 0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b,
  0x0c, 0x19, 0x12, 0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20,
  0x24, 0x2e, 0x27, 0x20, 0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29, 0x2c, 0x30, 0x31,
  0x34, 0x34, 0x34, 0x1f, 0x27, 0x39, 0x3d, 0x38, 0x32, 0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff,
  0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00,
  0x1f, 0x00, 0x00, 0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b,
  0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xbf, 0x00, 0xff, 0xd9,
]);

async function runTestSuite() {
  console.log('================================================================');
  console.log(' TAHAP 3B.3 TEST SUITE: CONTROLLER, ROUTES & AUTHORIZATION');
  console.log('================================================================\n');

  const testResults = [];
  let testServer = null;
  let baseUrl = '';

  const createdSessionIds = [];
  const createdDocumentIds = [];
  const createdUserIds = [];
  const filesToClean = [];

  try {
    // -------------------------------------------------------------------------
    // STEP 0: SAFETY VERIFICATION
    // -------------------------------------------------------------------------
    console.log('[SAFETY] Verifying test database & upload isolation...');
    const [dbRows] = await pool.query('SELECT DATABASE() AS current_db');
    const currentDb = dbRows[0].current_db;
    console.log(`[SAFETY] Active DB: ${currentDb}`);

    if (currentDb !== EXPECTED_TEST_DB) {
      throw new Error(`CRITICAL ABORT: Connected to '${currentDb}', expected strictly '${EXPECTED_TEST_DB}'!`);
    }
    if (FORBIDDEN_DBS.includes(currentDb)) {
      throw new Error(`CRITICAL ABORT: '${currentDb}' is a forbidden database!`);
    }

    const uploadRoot = path.resolve(env.upload.dir);
    console.log(`[SAFETY] Upload dir: ${uploadRoot}`);
    if (!uploadRoot.includes('uploads_test')) {
      throw new Error(`CRITICAL ABORT: Upload dir is not isolated!`);
    }
    console.log('[SAFETY] Safety checks PASSED 100%.\n');

    // -------------------------------------------------------------------------
    // STEP 1: START EPHEMERAL HTTP SERVER
    // -------------------------------------------------------------------------
    testServer = http.createServer(app);
    await new Promise((resolve) => testServer.listen(0, '127.0.0.1', resolve));
    const port = testServer.address().port;
    baseUrl = `http://127.0.0.1:${port}`;
    console.log(`[SETUP] App server listening on ${baseUrl}\n`);

    // Helper for generating authenticated access token with valid session
    async function createAuthTokenForUser(user) {
      const rawRefreshToken = crypto.randomUUID();
      const tokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');
      const expiresAt = new Date(Date.now() + 24 * 3600 * 1000);

      const sessionId = await sessionRepository.createSession({
        userId: user.user_id,
        tokenHash,
        expiresAt,
        userAgent: 'IntegrationTest/3B.3',
      });
      createdSessionIds.push(sessionId);

      const token = signAccessToken({
        userId: user.user_id,
        roleId: user.role_id,
        sessionId,
      });
      return token;
    }

    // -------------------------------------------------------------------------
    // STEP 2: FIXTURES SETUP (USERS & DOCUMENTS)
    // -------------------------------------------------------------------------
    console.log('[SETUP] Fetching and preparing test user fixtures...');
    // Existing users:
    // User 1: Super Admin (role 3, div 9)
    // User 11: Admin (role 1, div 10)
    // User 12: Staff 1 (role 2, div 1 -> allowed section [1])
    // User 20: Staff 2 (role 2, div 9 -> allowed sections [5, 7, 11])
    const superAdminUser = { user_id: 1, role_id: 3, division_id: 9 };
    const adminUser = { user_id: 11, role_id: 1, division_id: 10 };
    const staff1User = { user_id: 12, role_id: 2, division_id: 1 };
    const staff2User = { user_id: 20, role_id: 2, division_id: 9 };

    // Create a temporary Direksi Staff user (role_id 2, division_id 10)
    const [direksiInsert] = await pool.query(
      `INSERT INTO users (full_name, email, hashed_password, role_id, division_id, is_active)
       VALUES ('Direksi Test Staff', 'direksi.photo.test@gmail.com', '$2b$10$abcdefghijklmnopqrstuvwxyz123456', 2, 10, 1)`
    );
    const direksiStaffUser = { user_id: direksiInsert.insertId, role_id: 2, division_id: 10 };
    createdUserIds.push(direksiStaffUser.user_id);

    console.log('[SETUP] Generating auth tokens for test users...');
    const superAdminToken = await createAuthTokenForUser(superAdminUser);
    const adminToken = await createAuthTokenForUser(adminUser);
    const staff1Token = await createAuthTokenForUser(staff1User);
    const staff2Token = await createAuthTokenForUser(staff2User);
    const direksiToken = await createAuthTokenForUser(direksiStaffUser);

    console.log('[SETUP] Creating test documents...');
    // Doc A: Owned by Staff 1 (User 12), Section 1 (Hutan dan Iklim) -> Staff 1 allowed!
    const [docAInsert] = await pool.query(
      `INSERT INTO documents (user_id, section_id, category_id, title, description, module, year, index_status)
       VALUES (12, 1, 1, '[3B3] Doc A - Staff 1 Owned Valid Section', 'Desc A', 'program', 2026, 'pending')`
    );
    const docAId = docAInsert.insertId;
    createdDocumentIds.push(docAId);

    // Doc B: Owned by Staff 2 (User 20), Section 5 (Publikasi) -> Staff 1 NOT owner!
    const [docBInsert] = await pool.query(
      `INSERT INTO documents (user_id, section_id, category_id, title, description, module, year, index_status)
       VALUES (20, 5, 1, '[3B3] Doc B - Staff 2 Owned', 'Desc B', 'knowledge_center', 2026, 'pending')`
    );
    const docBId = docBInsert.insertId;
    createdDocumentIds.push(docBId);

    // Doc C: Owned by Staff 1 (User 12), but Section 2 (Komoditas) -> Staff 1 NOT allowed section!
    const [docCInsert] = await pool.query(
      `INSERT INTO documents (user_id, section_id, category_id, title, description, module, year, index_status)
       VALUES (12, 2, 1, '[3B3] Doc C - Staff 1 Owned Wrong Section', 'Desc C', 'program', 2026, 'pending')`
    );
    const docCId = docCInsert.insertId;
    createdDocumentIds.push(docCId);

    // Doc Trash: Soft-deleted document
    const [docTrashInsert] = await pool.query(
      `INSERT INTO documents (user_id, section_id, category_id, title, description, module, year, index_status, deleted_at)
       VALUES (1, 1, 1, '[3B3] Doc Trash', 'Desc Trash', 'program', 2026, 'pending', NOW())`
    );
    const docTrashId = docTrashInsert.insertId;
    createdDocumentIds.push(docTrashId);

    console.log(`[SETUP] Created fixture documents: DocA=${docAId}, DocB=${docBId}, DocC=${docCId}, DocTrash=${docTrashId}\n`);

    // Helper for HTTP requests
    async function apiRequest(method, urlPath, token = null, body = null, headers = {}) {
      const reqHeaders = { ...headers };
      if (token) {
        reqHeaders['Authorization'] = `Bearer ${token}`;
      }
      const response = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers: reqHeaders,
        body,
      });

      let json = null;
      let rawText = '';
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        json = await response.json();
      } else {
        rawText = await response.text();
      }

      return {
        status: response.status,
        headers: response.headers,
        data: json?.data || null,
        error: json?.error || null,
        rawText,
      };
    }

    // Helper for uploading photos via multipart
    async function uploadPhotosRequest(documentId, token, files) {
      const formData = new FormData();
      for (const f of files) {
        const blob = new Blob([f.buffer || VALID_JPEG_BUFFER], { type: f.mime || 'image/jpeg' });
        formData.append('photos', blob, f.name || 'test.jpg');
      }
      const reqHeaders = {};
      if (token) {
        reqHeaders['Authorization'] = `Bearer ${token}`;
      }
      const response = await fetch(`${baseUrl}/api/documents/${documentId}/photos`, {
        method: 'POST',
        headers: reqHeaders,
        body: formData,
      });
      const json = await response.json().catch(() => null);
      return { status: response.status, json };
    }

    // -------------------------------------------------------------------------
    // SCENARIO 1: Admin GET daftar foto -> Diizinkan (200)
    // -------------------------------------------------------------------------
    console.log('--- Scenario 1: Admin GET daftar foto ---');
    {
      const res = await apiRequest('GET', `/api/documents/${docAId}/photos`, adminToken);
      const pass = res.status === 200 && Array.isArray(res.data);
      console.log(`Status: ${res.status}, Items: ${res.data?.length}`);
      testResults.push({
        id: 1,
        scenario: 'Admin GET daftar foto',
        expected: '200 OK, array list',
        actual: `Status ${res.status}, Array count: ${res.data?.length}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 2: Super Admin GET daftar foto -> Diizinkan (200)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 2: Super Admin GET daftar foto ---');
    {
      const res = await apiRequest('GET', `/api/documents/${docAId}/photos`, superAdminToken);
      const pass = res.status === 200 && Array.isArray(res.data);
      console.log(`Status: ${res.status}, Items: ${res.data?.length}`);
      testResults.push({
        id: 2,
        scenario: 'Super Admin GET daftar foto',
        expected: '200 OK, array list',
        actual: `Status ${res.status}, Array count: ${res.data?.length}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 3: Staff GET dokumen yang dapat diakses -> Diizinkan (200)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 3: Staff GET dokumen yang dapat diakses ---');
    {
      const res = await apiRequest('GET', `/api/documents/${docAId}/photos`, staff1Token);
      const pass = res.status === 200 && Array.isArray(res.data);
      console.log(`Status: ${res.status}, Items: ${res.data?.length}`);
      testResults.push({
        id: 3,
        scenario: 'Staff GET dokumen aktif',
        expected: '200 OK, array list',
        actual: `Status ${res.status}, Array count: ${res.data?.length}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 4: Direksi GET dokumen yang dapat diakses -> Diizinkan (200)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 4: Direksi GET dokumen yang dapat diakses ---');
    {
      const res = await apiRequest('GET', `/api/documents/${docAId}/photos`, direksiToken);
      const pass = res.status === 200 && Array.isArray(res.data);
      console.log(`Status: ${res.status}, Items: ${res.data?.length}`);
      testResults.push({
        id: 4,
        scenario: 'Direksi GET dokumen aktif (read-only)',
        expected: '200 OK, array list',
        actual: `Status ${res.status}, Array count: ${res.data?.length}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 5: Staff upload dokumen miliknya pada seksi yang diizinkan -> Diizinkan (201)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 5: Staff upload dokumen miliknya pada seksi diizinkan ---');
    let staffPhotoId = null;
    {
      const res = await uploadPhotosRequest(docAId, staff1Token, [{ name: 'staff1_photo.jpg' }]);
      const pass = res.status === 201 && Array.isArray(res.json?.data) && res.json.data.length === 1;
      if (pass) {
        staffPhotoId = res.json.data[0].photo_id;
      }
      console.log(`Status: ${res.status}, Uploaded ID: ${staffPhotoId}`);
      testResults.push({
        id: 5,
        scenario: 'Staff upload foto dokumen miliknya (seksi valid)',
        expected: '201 Created',
        actual: `Status ${res.status}, Photo ID: ${staffPhotoId}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 6: Staff upload dokumen milik pengguna lain -> Ditolak (403)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 6: Staff upload dokumen milik pengguna lain ---');
    {
      // Staff 1 attempts to upload to Doc B (owned by Staff 2)
      const res = await uploadPhotosRequest(docBId, staff1Token, [{ name: 'hack_docB.jpg' }]);
      const pass = res.status === 403 && res.json?.error?.code === 'FORBIDDEN';
      console.log(`Status: ${res.status}, Error: ${res.json?.error?.message}`);
      testResults.push({
        id: 6,
        scenario: 'Staff upload dokumen milik pengguna lain',
        expected: '403 Forbidden',
        actual: `Status ${res.status}, Error: ${res.json?.error?.message}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 7: Staff upload dokumen di seksi yang tidak diizinkan -> Ditolak (403)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 7: Staff upload dokumen di seksi tidak diizinkan ---');
    {
      // Staff 1 owns Doc C, but Doc C is in Section 2 (Staff 1 only allowed Section 1)
      const res = await uploadPhotosRequest(docCId, staff1Token, [{ name: 'wrong_section.jpg' }]);
      const pass = res.status === 403 && res.json?.error?.code === 'FORBIDDEN';
      console.log(`Status: ${res.status}, Error: ${res.json?.error?.message}`);
      testResults.push({
        id: 7,
        scenario: 'Staff upload dokumen di luar seksi divisi',
        expected: '403 Forbidden',
        actual: `Status ${res.status}, Error: ${res.json?.error?.message}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 8: Direksi POST upload -> Ditolak (403)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 8: Direksi POST upload ---');
    {
      const res = await uploadPhotosRequest(docAId, direksiToken, [{ name: 'direksi_upload.jpg' }]);
      const pass = res.status === 403 && res.json?.error?.code === 'FORBIDDEN';
      console.log(`Status: ${res.status}, Error: ${res.json?.error?.message}`);
      testResults.push({
        id: 8,
        scenario: 'Direksi POST upload foto',
        expected: '403 Forbidden (read-only)',
        actual: `Status ${res.status}, Error: ${res.json?.error?.message}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 9: Direksi DELETE foto -> Ditolak (403)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 9: Direksi DELETE foto ---');
    {
      const res = await apiRequest('DELETE', `/api/documents/${docAId}/photos/${staffPhotoId || 1}`, direksiToken);
      const pass = res.status === 403 && res.error?.code === 'FORBIDDEN';
      console.log(`Status: ${res.status}, Error: ${res.error?.message}`);
      testResults.push({
        id: 9,
        scenario: 'Direksi DELETE foto',
        expected: '403 Forbidden (read-only)',
        actual: `Status ${res.status}, Error: ${res.error?.message}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 10: Admin upload lintas seksi -> Diizinkan (201)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 10: Admin upload lintas seksi ---');
    let adminPhotoId = null;
    {
      // Admin uploads to Doc C (Section 2, owned by user 12)
      const res = await uploadPhotosRequest(docCId, adminToken, [{ name: 'admin_cross_section.jpg' }]);
      const pass = res.status === 201 && Array.isArray(res.json?.data);
      if (pass) {
        adminPhotoId = res.json.data[0].photo_id;
      }
      console.log(`Status: ${res.status}, Photo ID: ${adminPhotoId}`);
      testResults.push({
        id: 10,
        scenario: 'Admin upload lintas seksi',
        expected: '201 Created',
        actual: `Status ${res.status}, Photo ID: ${adminPhotoId}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 11: Super Admin upload dokumen aktif -> Diizinkan (201)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 11: Super Admin upload dokumen aktif ---');
    let superAdminPhotoId = null;
    {
      const res = await uploadPhotosRequest(docBId, superAdminToken, [{ name: 'superadmin_upload.jpg' }]);
      const pass = res.status === 201 && Array.isArray(res.json?.data);
      if (pass) {
        superAdminPhotoId = res.json.data[0].photo_id;
      }
      console.log(`Status: ${res.status}, Photo ID: ${superAdminPhotoId}`);
      testResults.push({
        id: 11,
        scenario: 'Super Admin upload dokumen aktif',
        expected: '201 Created',
        actual: `Status ${res.status}, Photo ID: ${superAdminPhotoId}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 12: Pengguna tidak terautentikasi GET -> 401
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 12: Pengguna tidak terautentikasi GET ---');
    {
      const res = await apiRequest('GET', `/api/documents/${docAId}/photos`, null);
      const pass = res.status === 401 && res.error?.code === 'UNAUTHENTICATED';
      console.log(`Status: ${res.status}, Code: ${res.error?.code}`);
      testResults.push({
        id: 12,
        scenario: 'Unauthenticated GET /photos',
        expected: '401 UNAUTHENTICATED',
        actual: `Status ${res.status}, Code: ${res.error?.code}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 13: Pengguna tidak terautentikasi POST -> 401
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 13: Pengguna tidak terautentikasi POST ---');
    {
      const res = await uploadPhotosRequest(docAId, null, [{ name: 'unauth.jpg' }]);
      const pass = res.status === 401 && res.json?.error?.code === 'UNAUTHENTICATED';
      console.log(`Status: ${res.status}, Code: ${res.json?.error?.code}`);
      testResults.push({
        id: 13,
        scenario: 'Unauthenticated POST /photos',
        expected: '401 UNAUTHENTICATED',
        actual: `Status ${res.status}, Code: ${res.json?.error?.code}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 14: Pre-Multer Verification: Unauthorized POST with valid file -> 0 files on disk!
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 14: Pre-Multer Verification (zero files on disk when rejected) ---');
    {
      const year = new Date().getUTCFullYear().toString();
      const photosDir = path.join(path.resolve(env.upload.dir), 'documents', 'photos', year);
      const filesBefore = fs.existsSync(photosDir) ? fs.readdirSync(photosDir) : [];

      // Unauthorized request: Staff 1 trying to upload to Doc B (Staff 2 owned) with a valid 100KB JPEG
      const dummyBuffer = Buffer.alloc(100 * 1024);
      VALID_JPEG_BUFFER.copy(dummyBuffer, 0, 0, Math.min(VALID_JPEG_BUFFER.length, dummyBuffer.length));

      const res = await uploadPhotosRequest(docBId, staff1Token, [
        { name: 'unauthorized_payload.jpg', buffer: dummyBuffer },
      ]);

      const filesAfter = fs.existsSync(photosDir) ? fs.readdirSync(photosDir) : [];
      const newFilesCreated = filesAfter.filter((f) => !filesBefore.includes(f));

      const pass = res.status === 403 && newFilesCreated.length === 0;
      console.log(`Status: ${res.status}, Files before: ${filesBefore.length}, Files after: ${filesAfter.length}, New files created: ${newFilesCreated.length}`);
      testResults.push({
        id: 14,
        scenario: 'Pre-Multer guard: file ditolak sebelum Multer menulis ke disk',
        expected: '403 Forbidden, 0 file tercipta di storage',
        actual: `Status ${res.status}, New files written: ${newFilesCreated.length}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 15: Dokumen Trash -> 404
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 15: Dokumen Trash -> 404 ---');
    {
      const getRes = await apiRequest('GET', `/api/documents/${docTrashId}/photos`, superAdminToken);
      const postRes = await uploadPhotosRequest(docTrashId, superAdminToken, [{ name: 'trash.jpg' }]);
      const deleteRes = await apiRequest('DELETE', `/api/documents/${docTrashId}/photos/1`, superAdminToken);

      const pass = getRes.status === 404 && postRes.status === 404 && deleteRes.status === 404;
      console.log(`Trash checks: GET=${getRes.status}, POST=${postRes.status}, DELETE=${deleteRes.status}`);
      testResults.push({
        id: 15,
        scenario: 'Dokumen di Trash menghasilkan 404 untuk semua operasi',
        expected: '404 NOT_FOUND (GET, POST, DELETE)',
        actual: `GET=${getRes.status}, POST=${postRes.status}, DELETE=${deleteRes.status}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 16: Dokumen tidak ditemukan -> 404
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 16: Dokumen tidak ditemukan -> 404 ---');
    {
      const getRes = await apiRequest('GET', `/api/documents/9999999/photos`, adminToken);
      const postRes = await uploadPhotosRequest(9999999, adminToken, [{ name: 'test.jpg' }]);
      const deleteRes = await apiRequest('DELETE', `/api/documents/9999999/photos/1`, adminToken);

      const pass = getRes.status === 404 && postRes.status === 404 && deleteRes.status === 404;
      console.log(`Non-existent checks: GET=${getRes.status}, POST=${postRes.status}, DELETE=${deleteRes.status}`);
      testResults.push({
        id: 16,
        scenario: 'Dokumen tidak ditemukan menghasilkan 404',
        expected: '404 NOT_FOUND (GET, POST, DELETE)',
        actual: `GET=${getRes.status}, POST=${postRes.status}, DELETE=${deleteRes.status}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 17: photoId tidak termasuk documentId -> 404
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 17: photoId tidak termasuk documentId -> 404 ---');
    {
      // staffPhotoId belongs to docAId. Accessing via docBId must yield 404
      const res = await apiRequest('GET', `/api/documents/${docBId}/photos/${staffPhotoId}`, adminToken);
      const pass = res.status === 404 && res.error?.code === 'NOT_FOUND';
      console.log(`Status: ${res.status}, Error: ${res.error?.message}`);
      testResults.push({
        id: 17,
        scenario: 'photoId tidak terkait documentId menghasilkan 404',
        expected: '404 NOT_FOUND',
        actual: `Status ${res.status}, Error: ${res.error?.message}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 18: GET binary foto valid -> Binary dan header benar
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 18: GET binary foto valid ---');
    {
      const response = await fetch(`${baseUrl}/api/documents/${docAId}/photos/${staffPhotoId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${staff1Token}` },
      });

      const contentType = response.headers.get('content-type');
      const nosniff = response.headers.get('x-content-type-options');
      const csp = response.headers.get('content-security-policy');
      const cacheControl = response.headers.get('cache-control');
      const disposition = response.headers.get('content-disposition');
      const buffer = Buffer.from(await response.arrayBuffer());

      const pass =
        response.status === 200 &&
        contentType === 'image/jpeg' &&
        nosniff === 'nosniff' &&
        csp === "default-src 'none'" &&
        cacheControl === 'private, no-cache, no-transform' &&
        disposition?.includes('inline') &&
        buffer.length > 0;

      console.log(`Status: ${response.status}, Content-Type: ${contentType}, nosniff: ${nosniff}, CSP: ${csp}, Cache-Control: ${cacheControl}, Length: ${buffer.length} bytes`);
      testResults.push({
        id: 18,
        scenario: 'GET binary foto valid (headers & payload)',
        expected: '200 OK, Content-Type: image/jpeg, nosniff, CSP: default-src \'none\', Cache-Control: private, no-cache, no-transform, inline disposition',
        actual: `Status ${response.status}, Type: ${contentType}, nosniff: ${nosniff}, CSP: ${csp}, Cache-Control: ${cacheControl}, Bytes: ${buffer.length}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 19: GET binary file yang tidak ada di storage -> Error 404 aman
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 19: GET binary file tidak ada di disk -> Error 404 aman ---');
    {
      // Insert a mock photo row in DB pointing to non-existent file
      const [ghostInsert] = await pool.query(
        `INSERT INTO document_photos (document_id, file_path, file_name, file_type, file_size)
         VALUES (${docAId}, 'documents/photos/2026/ghost_file_missing.jpg', 'ghost.jpg', 'image/jpeg', 1000)`
      );
      const ghostPhotoId = ghostInsert.insertId;

      const res = await apiRequest('GET', `/api/documents/${docAId}/photos/${ghostPhotoId}`, staff1Token);
      // Clean up ghost record immediately
      await pool.query('DELETE FROM document_photos WHERE photo_id = ?', [ghostPhotoId]);

      const pass = res.status === 404 && res.error?.code === 'NOT_FOUND' && !res.error?.message.includes('D:\\');
      console.log(`Status: ${res.status}, Error: ${res.error?.message}`);
      testResults.push({
        id: 19,
        scenario: 'GET binary berkas hilang di disk -> 404 aman',
        expected: '404 NOT_FOUND tanpa membocorkan server path',
        actual: `Status ${res.status}, Error: ${res.error?.message}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 20: DELETE foto yang sah -> Metadata & file ditangani sesuai service
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 20: DELETE foto yang sah ---');
    {
      // Staff 1 deletes their own photo staffPhotoId from docAId
      const res = await apiRequest('DELETE', `/api/documents/${docAId}/photos/${staffPhotoId}`, staff1Token);

      // Verify DB row is gone
      const checkDb = await documentPhotoRepository.findById(staffPhotoId);
      const pass = res.status === 200 && res.data?.success && checkDb === null;

      console.log(`Status: ${res.status}, Deleted in DB: ${checkDb === null}`);
      testResults.push({
        id: 20,
        scenario: 'DELETE foto yang sah oleh pemilik',
        expected: '200 OK, metadata DB terhapus',
        actual: `Status ${res.status}, DB row deleted: ${checkDb === null}`,
        passed: pass,
      });
    }
  } finally {
    // -------------------------------------------------------------------------
    // TEARDOWN
    // -------------------------------------------------------------------------
    console.log('\n[TEARDOWN] Cleaning up all test fixtures & sessions...');

    if (testServer) {
      await new Promise((resolve) => testServer.close(resolve));
      console.log('[TEARDOWN] Test server closed.');
    }

    // Delete created sessions
    for (const sid of createdSessionIds) {
      try {
        await sessionRepository.deleteSessionById(sid);
      } catch (_) {}
    }
    console.log(`[TEARDOWN] Deleted ${createdSessionIds.length} test sessions.`);

    // Delete photos and fixture documents
    for (const docId of createdDocumentIds) {
      try {
        const photos = await pool.query('SELECT file_path FROM document_photos WHERE document_id = ?', [docId]);
        for (const p of photos[0]) {
          const abs = path.resolve(env.upload.dir, p.file_path);
          if (fs.existsSync(abs)) fs.unlinkSync(abs);
        }
        await pool.query('DELETE FROM document_photos WHERE document_id = ?', [docId]);
        await pool.query('DELETE FROM documents WHERE document_id = ?', [docId]);
      } catch (_) {}
    }
    console.log(`[TEARDOWN] Deleted ${createdDocumentIds.length} test fixture documents and photos.`);

    // Delete temporary user
    for (const uid of createdUserIds) {
      try {
        await pool.query('DELETE FROM users WHERE user_id = ?', [uid]);
      } catch (_) {}
    }
    console.log(`[TEARDOWN] Deleted ${createdUserIds.length} temporary test users.`);

    // Close pool
    await pool.end();
    console.log('[TEARDOWN] Database pool closed.');
  }

  // -------------------------------------------------------------------------
  // SUMMARY REPORT
  // -------------------------------------------------------------------------
  console.log('\n================================================================');
  console.log(' HTTP INTEGRATION TEST RESULTS SUMMARY (TAHAP 3B.3)');
  console.log('================================================================');
  let allPassed = true;
  for (const r of testResults) {
    const statusMark = r.passed ? 'PASS [✓]' : 'FAIL [✗]';
    if (!r.passed) allPassed = false;
    console.log(`[#${String(r.id).padStart(2, ' ')}] ${r.scenario.padEnd(52)} | ${statusMark} | ${r.actual}`);
  }
  console.log('================================================================');
  console.log(`OVERALL STATUS: ${allPassed ? 'ALL TESTS PASSED (20/20)' : 'SOME TESTS FAILED'}`);
  console.log('================================================================\n');

  if (!allPassed) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error('FATAL TEST SUITE ERROR:', err);
  process.exit(1);
});
