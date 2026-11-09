'use strict';

/**
 * test_phase_3b_photo_audit.js
 * Comprehensive Integration & Verification Test Suite for Tahap 3B.4
 * (Multi-Photo Attachment: Audit Trail Integration & Document Timeline).
 *
 * Verifies all 14 scenarios from Section 8 of Tahap 3B.4:
 * 1.  Upload 1 foto -> 1 event DOCUMENT_PHOTOS_ADDED pada timeline
 * 2.  Upload batch (2 foto) -> 1 event atomik dengan photo_count=2 & file_names
 * 3.  Upload gagal (limit > 5) -> 0 event audit baru
 * 4.  Upload gagal (DB error) -> 0 event audit baru
 * 5.  Upload gagal (audit error) -> rollback metadata, physical file unlinked
 * 6.  Delete foto -> 1 event DOCUMENT_PHOTO_DELETED pada timeline
 * 7.  Delete gagal (audit error) -> rollback metadata, physical file NOT unlinked
 * 8.  Delete non-matching photo (404) -> 0 event audit baru
 * 9.  Trash document -> operasi ditolak, 0 event audit baru
 * 10. Timeline query -> mengembalikan kedua event baru (ADDED & DELETED)
 * 11. Existing events -> legacy upload/delete/restore muncul tanpa perubahan
 * 12. Legacy events mapping -> DOCUMENT_SOFT_DELETED terpetakan ke DOCUMENT_DELETED
 * 13. Metadata sanitization -> zero filesystem paths leaked pada metadata & description
 * 14. Timeline chronological order -> urutan kronologis ASC terjamin
 *
 * Safety & Isolation:
 * - Database target: strictly madani_infosphere_revision2_test
 * - Upload storage: ./uploads_test
 * - Zero touch on madani_infosphere
 * - Full teardown of test fixtures in finally block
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
const activityLogService = require('./src/services/activity-log.service');
const activityLogRepository = require('./src/repositories/activity-log.repository');
const documentPhotoService = require('./src/services/document-photo.service');
const documentPhotoRepository = require('./src/repositories/document-photo.repository');
const documentRepository = require('./src/repositories/document.repository');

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

async function runAuditTestSuite() {
  console.log('================================================================');
  console.log(' TAHAP 3B.4 TEST SUITE: AUDIT TRAIL & DOCUMENT TIMELINE');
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
    console.log(`[SETUP] Ephemeral server listening on ${baseUrl}\n`);

    // Helper for generating authenticated access token with valid session
    async function createAuthTokenForUser(user) {
      const rawRefreshToken = crypto.randomUUID();
      const tokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');
      const expiresAt = new Date(Date.now() + 24 * 3600 * 1000);

      const sessionId = await sessionRepository.createSession({
        userId: user.user_id,
        tokenHash,
        expiresAt,
        userAgent: 'IntegrationTest/3B.4',
      });
      createdSessionIds.push(sessionId);

      const token = signAccessToken({
        userId: user.user_id,
        roleId: user.role_id,
        sessionId,
      });
      return token;
    }

    // Helper for API requests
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
      return { status: response.status, data: json?.data || null, error: json?.error || null };
    }

    // -------------------------------------------------------------------------
    // STEP 2: FIXTURES SETUP
    // -------------------------------------------------------------------------
    console.log('[SETUP] Preparing test user fixtures...');
    // Existing users: User 11 is Admin (role 1, div 10)
    const adminUser = {
      user_id: 11,
      role_id: 1,
      division_id: 10,
      full_name: 'Admin Test',
      email: 'admin.audit@test.local',
    };
    const adminToken = await createAuthTokenForUser(adminUser);

    console.log('[SETUP] Creating test fixture documents...');
    // Document 1: Active document for audit testing
    const [doc1Insert] = await pool.query(
      `INSERT INTO documents (user_id, section_id, category_id, title, description, module, year, index_status)
       VALUES (11, 1, 1, '[3B4] Audit Test Document Active', 'Document for photo audit trail testing', 'program', 2026, 'pending')`
    );
    const doc1Id = doc1Insert.insertId;
    createdDocumentIds.push(doc1Id);

    // Document 2: Soft-deleted document
    const [docTrashInsert] = await pool.query(
      `INSERT INTO documents (user_id, section_id, category_id, title, description, module, year, index_status, deleted_at)
       VALUES (11, 1, 1, '[3B4] Audit Test Document Trash', 'Soft deleted document', 'program', 2026, 'pending', NOW())`
    );
    const docTrashId = docTrashInsert.insertId;
    createdDocumentIds.push(docTrashId);

    console.log(`[SETUP] Fixtures created: Doc1=${doc1Id}, DocTrash=${docTrashId}\n`);

    // =========================================================================
    // SCENARIO 1: Upload 1 foto -> 1 event DOCUMENT_PHOTOS_ADDED pada timeline
    // =========================================================================
    console.log('--- Scenario 1: Upload 1 foto -> 1 event DOCUMENT_PHOTOS_ADDED ---');
    {
      const upRes = await uploadPhotosRequest(doc1Id, adminToken, [{ name: 'audit_single.jpg' }]);
      console.log(`Upload status: ${upRes.status}, items: ${upRes.data?.length}`);

      const trailRes = await apiRequest('GET', `/api/documents/${doc1Id}/audit-trail`, adminToken);
      console.log(`Audit trail status: ${trailRes.status}, total items: ${trailRes.data?.length}`);

      const photoEvents = (trailRes.data || []).filter((e) => e.action === 'DOCUMENT_PHOTOS_ADDED');
      const latestPhotoEvent = photoEvents[photoEvents.length - 1];

      const pass =
        upRes.status === 201 &&
        trailRes.status === 200 &&
        photoEvents.length === 1 &&
        latestPhotoEvent &&
        latestPhotoEvent.metadata?.photo_count === 1 &&
        Array.isArray(latestPhotoEvent.metadata?.file_names) &&
        latestPhotoEvent.metadata?.file_names.includes('audit_single.jpg') &&
        latestPhotoEvent.actor?.name !== null;

      testResults.push({
        id: 1,
        scenario: 'Upload 1 foto -> 1 DOCUMENT_PHOTOS_ADDED event',
        passed: pass,
        actual: `Event count: ${photoEvents.length}, photo_count: ${latestPhotoEvent?.metadata?.photo_count}, files: ${latestPhotoEvent?.metadata?.file_names?.join(', ')}`,
      });
      console.log(`Scenario 1: ${pass ? 'PASS' : 'FAIL'}\n`);
    }

    // =========================================================================
    // SCENARIO 2: Upload batch (2 foto) -> 1 event atomik dengan photo_count=2 & file_names
    // =========================================================================
    console.log('--- Scenario 2: Upload batch (2 foto) -> 1 event atomik ---');
    {
      const upRes = await uploadPhotosRequest(doc1Id, adminToken, [
        { name: 'batch_photo_a.jpg' },
        { name: 'batch_photo_b.jpg' },
      ]);
      console.log(`Upload status: ${upRes.status}, items: ${upRes.data?.length}`);

      const trailRes = await apiRequest('GET', `/api/documents/${doc1Id}/audit-trail`, adminToken);
      const photoAddedEvents = (trailRes.data || []).filter((e) => e.action === 'DOCUMENT_PHOTOS_ADDED');
      const latestEvent = photoAddedEvents[photoAddedEvents.length - 1];

      const pass =
        upRes.status === 201 &&
        photoAddedEvents.length === 2 && // 1 from Scenario 1 + 1 from Scenario 2
        latestEvent &&
        latestEvent.metadata?.photo_count === 2 &&
        Array.isArray(latestEvent.metadata?.file_names) &&
        latestEvent.metadata?.file_names.length === 2 &&
        latestEvent.metadata?.file_names.includes('batch_photo_a.jpg') &&
        latestEvent.metadata?.file_names.includes('batch_photo_b.jpg');

      testResults.push({
        id: 2,
        scenario: 'Upload batch (2 foto) -> 1 atomic event (count=2)',
        passed: pass,
        actual: `Total added events: ${photoAddedEvents.length}, latest photo_count: ${latestEvent?.metadata?.photo_count}, files: ${latestEvent?.metadata?.file_names?.join(', ')}`,
      });
      console.log(`Scenario 2: ${pass ? 'PASS' : 'FAIL'}\n`);
    }

    // =========================================================================
    // SCENARIO 3: Upload gagal (limit > 5) -> 0 event audit baru
    // =========================================================================
    console.log('--- Scenario 3: Upload gagal (limit > 5) -> 0 event audit baru ---');
    {
      // Doc 1 currently has 1 + 2 = 3 photos.
      // Attempting to upload 3 more photos -> 3 + 3 = 6 > 5 (exceeds limit).
      const [countBeforeRows] = await pool.query(
        "SELECT COUNT(*) AS c FROM activity_logs WHERE entity_id = ? AND action = 'DOCUMENT_PHOTOS_ADDED'",
        [doc1Id]
      );
      const countBefore = Number(countBeforeRows[0].c);

      const upRes = await uploadPhotosRequest(doc1Id, adminToken, [
        { name: 'extra_1.jpg' },
        { name: 'extra_2.jpg' },
        { name: 'extra_3.jpg' },
      ]);
      console.log(`Upload status (expected 400): ${upRes.status}`);

      const [countAfterRows] = await pool.query(
        "SELECT COUNT(*) AS c FROM activity_logs WHERE entity_id = ? AND action = 'DOCUMENT_PHOTOS_ADDED'",
        [doc1Id]
      );
      const countAfter = Number(countAfterRows[0].c);

      const pass = upRes.status === 400 && countBefore === countAfter;

      testResults.push({
        id: 3,
        scenario: 'Upload gagal (limit > 5) -> 0 audit events added',
        passed: pass,
        actual: `Status: ${upRes.status}, countBefore: ${countBefore}, countAfter: ${countAfter}`,
      });
      console.log(`Scenario 3: ${pass ? 'PASS' : 'FAIL'}\n`);
    }

    // =========================================================================
    // SCENARIO 4: Upload gagal (DB error) -> 0 event audit baru
    // =========================================================================
    console.log('--- Scenario 4: Upload gagal (DB error) -> 0 event audit baru ---');
    {
      const [countBeforeRows] = await pool.query(
        "SELECT COUNT(*) AS c FROM activity_logs WHERE entity_id = ?",
        [doc1Id]
      );
      const countBefore = Number(countBeforeRows[0].c);

      // Create a temporary file on disk to simulate upload
      const tempPhotoName = 'test_db_err.jpg';
      const tempPhotoPath = path.resolve(uploadRoot, 'documents', 'photos', tempPhotoName);
      fs.mkdirSync(path.dirname(tempPhotoPath), { recursive: true });
      fs.writeFileSync(tempPhotoPath, VALID_JPEG_BUFFER);

      let serviceError = null;
      try {
        // Pass invalid file_path / oversized or null fields that violate repository/DB constraints
        // Or directly call addPhotos with a mocked repository createBulk that throws
        const origCreateBulk = documentPhotoRepository.createBulk;
        documentPhotoRepository.createBulk = async () => {
          throw new Error('SIMULATED_DB_ERROR_ON_BULK_INSERT');
        };

        try {
          await documentPhotoService.addPhotos(
            doc1Id,
            [{ path: tempPhotoPath, originalname: tempPhotoName, mimetype: 'image/jpeg', size: VALID_JPEG_BUFFER.length }],
            adminUser
          );
        } finally {
          documentPhotoRepository.createBulk = origCreateBulk;
        }
      } catch (err) {
        serviceError = err;
      }

      const [countAfterRows] = await pool.query(
        "SELECT COUNT(*) AS c FROM activity_logs WHERE entity_id = ?",
        [doc1Id]
      );
      const countAfter = Number(countAfterRows[0].c);

      const pass =
        serviceError !== null &&
        serviceError.message === 'SIMULATED_DB_ERROR_ON_BULK_INSERT' &&
        countBefore === countAfter;

      testResults.push({
        id: 4,
        scenario: 'Upload gagal (DB error) -> 0 event audit baru',
        passed: pass,
        actual: `Error: ${serviceError?.message}, countBefore: ${countBefore}, countAfter: ${countAfter}`,
      });
      console.log(`Scenario 4: ${pass ? 'PASS' : 'FAIL'}\n`);
    }

    // =========================================================================
    // SCENARIO 5: Upload gagal (audit error) -> rollback metadata & physical file unlinked
    // =========================================================================
    console.log('--- Scenario 5: Upload gagal (audit error) -> rollback & file unlinked ---');
    {
      const tempPhotoName = 'audit_failure_test.jpg';
      const tempPhotoPath = path.resolve(uploadRoot, 'documents', 'photos', tempPhotoName);
      fs.mkdirSync(path.dirname(tempPhotoPath), { recursive: true });
      fs.writeFileSync(tempPhotoPath, VALID_JPEG_BUFFER);

      const [photosBefore] = await pool.query('SELECT COUNT(*) AS c FROM document_photos WHERE document_id = ?', [doc1Id]);
      const photoCountBefore = Number(photosBefore[0].c);

      const origLogActivity = activityLogService.logActivity;
      activityLogService.logActivity = async () => {
        throw new Error('SIMULATED_AUDIT_LOG_PERSISTENCE_FAILURE');
      };

      let thrownErr = null;
      try {
        await documentPhotoService.addPhotos(
          doc1Id,
          [{ path: tempPhotoPath, originalname: tempPhotoName, mimetype: 'image/jpeg', size: VALID_JPEG_BUFFER.length }],
          adminUser
        );
      } catch (err) {
        thrownErr = err;
      } finally {
        activityLogService.logActivity = origLogActivity;
      }

      const [photosAfter] = await pool.query('SELECT COUNT(*) AS c FROM document_photos WHERE document_id = ?', [doc1Id]);
      const photoCountAfter = Number(photosAfter[0].c);
      const fileStillOnDisk = fs.existsSync(tempPhotoPath);

      const pass =
        thrownErr !== null &&
        thrownErr.message === 'SIMULATED_AUDIT_LOG_PERSISTENCE_FAILURE' &&
        photoCountBefore === photoCountAfter &&
        !fileStillOnDisk;

      testResults.push({
        id: 5,
        scenario: 'Upload gagal (audit error) -> rollback & file unlinked',
        passed: pass,
        actual: `Error: ${thrownErr?.message}, photoCountBefore: ${photoCountBefore}, photoCountAfter: ${photoCountAfter}, fileOnDisk: ${fileStillOnDisk}`,
      });
      console.log(`Scenario 5: ${pass ? 'PASS' : 'FAIL'}\n`);
    }

    // =========================================================================
    // SCENARIO 6: Delete foto -> 1 event DOCUMENT_PHOTO_DELETED pada timeline
    // =========================================================================
    console.log('--- Scenario 6: Delete foto -> 1 event DOCUMENT_PHOTO_DELETED ---');
    let deletedPhotoId = null;
    let deletedPhotoFileName = null;
    {
      const [photos] = await pool.query(
        'SELECT photo_id, file_name FROM document_photos WHERE document_id = ? ORDER BY photo_id ASC LIMIT 1',
        [doc1Id]
      );
      deletedPhotoId = photos[0].photo_id;
      deletedPhotoFileName = photos[0].file_name;

      const delRes = await apiRequest('DELETE', `/api/documents/${doc1Id}/photos/${deletedPhotoId}`, adminToken);
      console.log(`Delete status: ${delRes.status}`);

      const trailRes = await apiRequest('GET', `/api/documents/${doc1Id}/audit-trail`, adminToken);
      const delEvents = (trailRes.data || []).filter((e) => e.action === 'DOCUMENT_PHOTO_DELETED');
      const latestDelEvent = delEvents[delEvents.length - 1];

      const pass =
        delRes.status === 200 &&
        delEvents.length === 1 &&
        latestDelEvent &&
        latestDelEvent.metadata?.photo_id === deletedPhotoId &&
        latestDelEvent.metadata?.file_name === deletedPhotoFileName;

      testResults.push({
        id: 6,
        scenario: 'Delete foto -> 1 DOCUMENT_PHOTO_DELETED event',
        passed: pass,
        actual: `Delete status: ${delRes.status}, event photo_id: ${latestDelEvent?.metadata?.photo_id}, file_name: ${latestDelEvent?.metadata?.file_name}`,
      });
      console.log(`Scenario 6: ${pass ? 'PASS' : 'FAIL'}\n`);
    }

    // =========================================================================
    // SCENARIO 7: Delete gagal (audit error) -> rollback metadata & file NOT unlinked
    // =========================================================================
    console.log('--- Scenario 7: Delete gagal (audit error) -> rollback & file NOT unlinked ---');
    {
      // First, get an existing photo row and find its physical file path
      const [existingPhotos] = await pool.query(
        'SELECT photo_id, file_path, file_name FROM document_photos WHERE document_id = ? ORDER BY photo_id ASC LIMIT 1',
        [doc1Id]
      );
      const targetPhoto = existingPhotos[0];
      const targetAbsPath = path.resolve(uploadRoot, targetPhoto.file_path);

      // Verify physical file exists before test
      if (!fs.existsSync(targetAbsPath)) {
        fs.mkdirSync(path.dirname(targetAbsPath), { recursive: true });
        fs.writeFileSync(targetAbsPath, VALID_JPEG_BUFFER);
      }

      const origLogActivity = activityLogService.logActivity;
      activityLogService.logActivity = async () => {
        throw new Error('SIMULATED_AUDIT_LOG_ERROR_ON_DELETE');
      };

      let thrownErr = null;
      try {
        await documentPhotoService.deletePhoto(doc1Id, targetPhoto.photo_id, adminUser);
      } catch (err) {
        thrownErr = err;
      } finally {
        activityLogService.logActivity = origLogActivity;
      }

      // Verify row STILL exists in database
      const [rowCheck] = await pool.query(
        'SELECT photo_id FROM document_photos WHERE photo_id = ?',
        [targetPhoto.photo_id]
      );
      const rowStillExists = rowCheck.length > 0;
      const fileStillOnDisk = fs.existsSync(targetAbsPath);

      const pass =
        thrownErr !== null &&
        thrownErr.message === 'SIMULATED_AUDIT_LOG_ERROR_ON_DELETE' &&
        rowStillExists &&
        fileStillOnDisk;

      testResults.push({
        id: 7,
        scenario: 'Delete gagal (audit error) -> rollback metadata & file NOT unlinked',
        passed: pass,
        actual: `Error: ${thrownErr?.message}, rowStillExists: ${rowStillExists}, fileStillOnDisk: ${fileStillOnDisk}`,
      });
      console.log(`Scenario 7: ${pass ? 'PASS' : 'FAIL'}\n`);
    }

    // =========================================================================
    // SCENARIO 8: Delete non-matching photo -> 404, 0 new audit events
    // =========================================================================
    console.log('--- Scenario 8: Delete non-matching photo (404) -> 0 new audit events ---');
    {
      const [countBeforeRows] = await pool.query(
        "SELECT COUNT(*) AS c FROM activity_logs WHERE entity_id = ? AND action = 'DOCUMENT_PHOTO_DELETED'",
        [doc1Id]
      );
      const countBefore = Number(countBeforeRows[0].c);

      const delRes = await apiRequest('DELETE', `/api/documents/${doc1Id}/photos/999999`, adminToken);
      console.log(`Delete status (expected 404): ${delRes.status}`);

      const [countAfterRows] = await pool.query(
        "SELECT COUNT(*) AS c FROM activity_logs WHERE entity_id = ? AND action = 'DOCUMENT_PHOTO_DELETED'",
        [doc1Id]
      );
      const countAfter = Number(countAfterRows[0].c);

      const pass = delRes.status === 404 && countBefore === countAfter;

      testResults.push({
        id: 8,
        scenario: 'Delete non-matching photo (404) -> 0 audit events added',
        passed: pass,
        actual: `Status: ${delRes.status}, countBefore: ${countBefore}, countAfter: ${countAfter}`,
      });
      console.log(`Scenario 8: ${pass ? 'PASS' : 'FAIL'}\n`);
    }

    // =========================================================================
    // SCENARIO 9: Trash document -> operations rejected, 0 new audit events
    // =========================================================================
    console.log('--- Scenario 9: Trash document -> operations rejected, 0 new audit events ---');
    {
      const [countBeforeRows] = await pool.query(
        'SELECT COUNT(*) AS c FROM activity_logs WHERE entity_id = ?',
        [docTrashId]
      );
      const countBefore = Number(countBeforeRows[0].c);

      const upRes = await uploadPhotosRequest(docTrashId, adminToken, [{ name: 'trash_attempt.jpg' }]);
      console.log(`Upload to trash doc status (expected 404): ${upRes.status}`);

      const delRes = await apiRequest('DELETE', `/api/documents/${docTrashId}/photos/1`, adminToken);
      console.log(`Delete from trash doc status (expected 404): ${delRes.status}`);

      const [countAfterRows] = await pool.query(
        'SELECT COUNT(*) AS c FROM activity_logs WHERE entity_id = ?',
        [docTrashId]
      );
      const countAfter = Number(countAfterRows[0].c);

      const pass = upRes.status === 404 && delRes.status === 404 && countBefore === countAfter;

      testResults.push({
        id: 9,
        scenario: 'Trash document -> rejected (404), 0 audit events added',
        passed: pass,
        actual: `Upload status: ${upRes.status}, Delete status: ${delRes.status}, countBefore: ${countBefore}, countAfter: ${countAfter}`,
      });
      console.log(`Scenario 9: ${pass ? 'PASS' : 'FAIL'}\n`);
    }

    // =========================================================================
    // SCENARIO 10: Timeline query -> returns both new events (ADDED & DELETED)
    // =========================================================================
    console.log('--- Scenario 10: Timeline query -> returns both new events ---');
    {
      const trailRes = await apiRequest('GET', `/api/documents/${doc1Id}/audit-trail`, adminToken);
      const items = trailRes.data || [];

      const hasAdded = items.some((i) => i.action === 'DOCUMENT_PHOTOS_ADDED');
      const hasDeleted = items.some((i) => i.action === 'DOCUMENT_PHOTO_DELETED');

      const pass = trailRes.status === 200 && hasAdded && hasDeleted;

      testResults.push({
        id: 10,
        scenario: 'Timeline query -> returns both ADDED and DELETED events',
        passed: pass,
        actual: `Status: ${trailRes.status}, total items: ${items.length}, hasAdded: ${hasAdded}, hasDeleted: ${hasDeleted}`,
      });
      console.log(`Scenario 10: ${pass ? 'PASS' : 'FAIL'}\n`);
    }

    // =========================================================================
    // SCENARIO 11: Existing events -> legacy upload/delete/restore appear unchanged
    // =========================================================================
    console.log('--- Scenario 11: Existing events -> legacy upload/delete/restore intact ---');
    {
      // Insert legacy events into activity_logs for doc1
      await pool.query(
        `INSERT INTO activity_logs (user_id, actor_name_snapshot, actor_email_snapshot, actor_role_snapshot, action, entity_type, entity_id, description, created_at)
         VALUES
         (11, 'Admin Test', 'admin.audit@test.local', 'Admin', 'DOCUMENT_UPLOADED', 'document', ?, 'Dokumen diunggah ke Program', '2026-10-01 10:00:00'),
         (11, 'Admin Test', 'admin.audit@test.local', 'Admin', 'DOCUMENT_RESTORED', 'document', ?, 'Dokumen dipulihkan dari tempat sampah', '2026-10-02 11:00:00')`,
        [doc1Id, doc1Id]
      );

      const trailRes = await apiRequest('GET', `/api/documents/${doc1Id}/audit-trail`, adminToken);
      const items = trailRes.data || [];

      const uploadedEvent = items.find((i) => i.action === 'DOCUMENT_UPLOADED');
      const restoredEvent = items.find((i) => i.action === 'DOCUMENT_RESTORED');

      const pass =
        uploadedEvent !== undefined &&
        uploadedEvent.description === 'Dokumen diunggah ke Program' &&
        restoredEvent !== undefined &&
        restoredEvent.description === 'Dokumen dipulihkan dari tempat sampah';

      testResults.push({
        id: 11,
        scenario: 'Existing events -> legacy events intact & uncorrupted',
        passed: pass,
        actual: `Found UPLOADED: ${Boolean(uploadedEvent)}, Found RESTORED: ${Boolean(restoredEvent)}`,
      });
      console.log(`Scenario 11: ${pass ? 'PASS' : 'FAIL'}\n`);
    }

    // =========================================================================
    // SCENARIO 12: Legacy events mapping -> DOCUMENT_SOFT_DELETED to DOCUMENT_DELETED
    // =========================================================================
    console.log('--- Scenario 12: Legacy events mapping -> DOCUMENT_SOFT_DELETED to DOCUMENT_DELETED ---');
    {
      // Insert a legacy row with DOCUMENT_SOFT_DELETED directly in activity_logs
      await pool.query(
        `INSERT INTO activity_logs (user_id, actor_name_snapshot, actor_email_snapshot, actor_role_snapshot, action, entity_type, entity_id, description, created_at)
         VALUES (11, 'Admin Test', 'admin.audit@test.local', 'Admin', 'DOCUMENT_SOFT_DELETED', 'document', ?, 'Dokumen dipindahkan ke tempat sampah', '2026-10-01 15:00:00')`,
        [doc1Id]
      );

      const trailRes = await apiRequest('GET', `/api/documents/${doc1Id}/audit-trail`, adminToken);
      const items = trailRes.data || [];

      // None of the items should have action === 'DOCUMENT_SOFT_DELETED'
      const softDeletedItem = items.find((i) => i.action === 'DOCUMENT_SOFT_DELETED');
      // The mapped event must be 'DOCUMENT_DELETED' with matching description
      const mappedDeletedItem = items.find(
        (i) => i.action === 'DOCUMENT_DELETED' && i.description === 'Dokumen dipindahkan ke tempat sampah'
      );

      const pass = softDeletedItem === undefined && mappedDeletedItem !== undefined;

      testResults.push({
        id: 12,
        scenario: 'Legacy mapping -> DOCUMENT_SOFT_DELETED mapped to DOCUMENT_DELETED',
        passed: pass,
        actual: `Has softDeleted: ${Boolean(softDeletedItem)}, Mapped item found: ${Boolean(mappedDeletedItem)}`,
      });
      console.log(`Scenario 12: ${pass ? 'PASS' : 'FAIL'}\n`);
    }

    // =========================================================================
    // SCENARIO 13: Metadata sanitization -> zero filesystem paths leaked
    // =========================================================================
    console.log('--- Scenario 13: Metadata sanitization -> zero filesystem paths leaked ---');
    {
      const [logRows] = await pool.query(
        `SELECT action, description, metadata
         FROM activity_logs
         WHERE entity_id = ? AND action IN ('DOCUMENT_PHOTOS_ADDED', 'DOCUMENT_PHOTO_DELETED')`,
        [doc1Id]
      );

      let leakedCount = 0;
      const inspectedSamples = [];

      for (const row of logRows) {
        const desc = row.description || '';
        const metaStr = typeof row.metadata === 'object' ? JSON.stringify(row.metadata) : (row.metadata || '');

        inspectedSamples.push({ action: row.action, desc, meta: metaStr });

        // Check if any path indicators leaked
        if (
          desc.includes('uploads') ||
          desc.includes('/') ||
          desc.includes('\\') ||
          metaStr.includes('uploads') ||
          metaStr.includes('file_path') ||
          metaStr.includes('/') ||
          metaStr.includes('\\\\')
        ) {
          leakedCount++;
        }
      }

      const pass = logRows.length > 0 && leakedCount === 0;

      testResults.push({
        id: 13,
        scenario: 'Metadata sanitization -> zero filesystem paths leaked',
        passed: pass,
        actual: `Inspected: ${logRows.length} rows, Leaks detected: ${leakedCount}`,
      });
      console.log(`Scenario 13: ${pass ? 'PASS' : 'FAIL'}\n`);
    }

    // =========================================================================
    // SCENARIO 14: Timeline chronological order -> correct ASC ordering
    // =========================================================================
    console.log('--- Scenario 14: Timeline chronological order -> correct ASC ordering ---');
    {
      const trailRes = await apiRequest('GET', `/api/documents/${doc1Id}/audit-trail`, adminToken);
      const items = trailRes.data || [];

      let isChronological = true;
      for (let i = 0; i < items.length - 1; i++) {
        const curr = new Date(items[i].created_at).getTime();
        const next = new Date(items[i + 1].created_at).getTime();

        if (curr > next) {
          isChronological = false;
          break;
        } else if (curr === next) {
          // If timestamps are equal, check activity_log_id
          if (items[i].activity_log_id > items[i + 1].activity_log_id) {
            isChronological = false;
            break;
          }
        }
      }

      const pass = items.length >= 4 && isChronological;

      testResults.push({
        id: 14,
        scenario: 'Timeline chronological order -> strictly ASC',
        passed: pass,
        actual: `Items count: ${items.length}, isChronological: ${isChronological}`,
      });
      console.log(`Scenario 14: ${pass ? 'PASS' : 'FAIL'}\n`);
    }
  } finally {
    // -------------------------------------------------------------------------
    // STEP 4: CLEANUP & TEARDOWN
    // -------------------------------------------------------------------------
    console.log('[TEARDOWN] Starting test fixture teardown...');

    // Close HTTP server
    if (testServer) {
      await new Promise((resolve) => testServer.close(resolve));
      console.log('[TEARDOWN] Ephemeral server closed.');
    }

    // Delete sessions
    for (const sid of createdSessionIds) {
      try {
        await sessionRepository.deleteSessionById(sid);
      } catch (_) {}
    }
    console.log(`[TEARDOWN] Deleted ${createdSessionIds.length} test sessions.`);

    // Delete activity logs, photos, and fixture documents
    for (const docId of createdDocumentIds) {
      try {
        // Delete activity logs
        await pool.query("DELETE FROM activity_logs WHERE entity_type = 'document' AND entity_id = ?", [docId]);

        // Unlink and delete photos
        const photos = await pool.query('SELECT file_path FROM document_photos WHERE document_id = ?', [docId]);
        for (const p of photos[0]) {
          const abs = path.resolve(env.upload.dir, p.file_path);
          if (fs.existsSync(abs)) fs.unlinkSync(abs);
        }
        await pool.query('DELETE FROM document_photos WHERE document_id = ?', [docId]);

        // Delete documents
        await pool.query('DELETE FROM documents WHERE document_id = ?', [docId]);
      } catch (_) {}
    }
    console.log(`[TEARDOWN] Deleted test documents, photos, and activity logs.`);

    // Close pool
    await pool.end();
    console.log('[TEARDOWN] Database pool closed.');
  }

  // -------------------------------------------------------------------------
  // SUMMARY REPORT
  // -------------------------------------------------------------------------
  console.log('\n================================================================');
  console.log(' AUDIT TRAIL TEST RESULTS SUMMARY (TAHAP 3B.4)');
  console.log('================================================================');
  let allPassed = true;
  for (const r of testResults) {
    const statusMark = r.passed ? 'PASS [✓]' : 'FAIL [✗]';
    if (!r.passed) allPassed = false;
    console.log(`[#${String(r.id).padStart(2, ' ')}] ${r.scenario.padEnd(54)} | ${statusMark} | ${r.actual}`);
  }
  console.log('================================================================');
  console.log(`OVERALL STATUS: ${allPassed ? 'ALL TESTS PASSED (14/14)' : 'SOME TESTS FAILED'}`);
  console.log('================================================================\n');

  if (!allPassed) {
    process.exit(1);
  }
}

runAuditTestSuite().catch((err) => {
  console.error('FATAL TEST SUITE ERROR:', err);
  process.exit(1);
});

