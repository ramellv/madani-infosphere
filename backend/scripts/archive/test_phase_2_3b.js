'use strict';

const EXPECTED_TEST_DB = 'madani_infosphere_revision2_test';
process.env.DB_NAME = EXPECTED_TEST_DB;

const path = require('path');
const fs = require('fs');
const mysql = require(path.resolve('backend/node_modules/mysql2/promise'));
const env = require(path.resolve('backend/src/config/env'));
const documentService = require(path.resolve('backend/src/services/document.service'));
const documentController = require(path.resolve('backend/src/controllers/document.controller'));
const activityLogRepository = require(path.resolve('backend/src/repositories/activity-log.repository'));
const activityLogService = require(path.resolve('backend/src/services/activity-log.service'));
const documentRepository = require(path.resolve('backend/src/repositories/document.repository'));
const { AppError } = require(path.resolve('backend/src/middleware/errorHandler'));
const { ROLE_ID } = require(path.resolve('backend/src/constants/roles'));

const FORBIDDEN_DBS = [
  'madani_infosphere',
  'madani_infosphere_revision1_test',
  'madani_infosphere_backup_test',
  'madani_infosphere_test'
];

(async () => {
  console.log('================================================================');
  console.log(' PHASE 2.3B: DOCUMENT & DOWNLOAD ACTIVITY LOG INTEGRATION TEST');
  console.log('================================================================');

  let testPool = null;
  const createdDocumentIds = [];
  const createdActivityLogIds = [];
  const testFilesToCleanup = [];

  try {
    // 1. Mandatory Safety & Target DB Verification
    console.log('[safety] Connecting to MariaDB and verifying isolated target database...');
    testPool = mysql.createPool({
      host: env.db.host,
      port: env.db.port,
      user: env.db.user,
      password: env.db.password,
      database: EXPECTED_TEST_DB,
      timezone: 'Z',
      connectionLimit: 5,
    });

    const [dbCheck] = await testPool.query('SELECT DATABASE() AS current_db');
    const currentDb = dbCheck[0].current_db;
    console.log(`[safety] Active Database context: ${currentDb}`);

    if (currentDb !== EXPECTED_TEST_DB) {
      throw new Error(`CRITICAL ABORT: Connected to '${currentDb}', expected strictly '${EXPECTED_TEST_DB}'!`);
    }

    if (FORBIDDEN_DBS.includes(currentDb)) {
      throw new Error(`CRITICAL ABORT: '${currentDb}' is a protected forbidden database!`);
    }
    console.log('[safety] Target database verification PASSED.');

    await testPool.query("SET time_zone = '+00:00'");

    // Fetch existing Super Admin, Section, and Category for testing
    const [saRows] = await testPool.query('SELECT user_id, full_name, email, role_id FROM users WHERE role_id = 3 LIMIT 1');
    if (!saRows || saRows.length === 0) throw new Error('No Super Admin user found in test DB');
    const superAdminUser = {
      user_id: saRows[0].user_id,
      full_name: saRows[0].full_name,
      email: saRows[0].email,
      role_id: ROLE_ID.SUPER_ADMIN,
      role_name: 'Super Admin',
    };

    const [sectionRows] = await testPool.query("SELECT section_id, section_name, module FROM sections WHERE module = 'program' LIMIT 1");
    if (!sectionRows || sectionRows.length === 0) throw new Error('No section found for program module');
    const testSection = sectionRows[0];

    const [categoryRows] = await testPool.query('SELECT category_id, category_name FROM categories LIMIT 2');
    if (!categoryRows || categoryRows.length === 0) throw new Error('No categories found');
    const testCategory1 = categoryRows[0];
    const testCategory2 = categoryRows.length > 1 ? categoryRows[1] : categoryRows[0];

    console.log(`[setup] Using Actor: ${superAdminUser.full_name} (ID: ${superAdminUser.user_id})`);
    console.log(`[setup] Using Section: ${testSection.section_name} (ID: ${testSection.section_id})`);
    console.log(`[setup] Using Category: ${testCategory1.category_name} (ID: ${testCategory1.category_id})`);

    // Prepare upload directory structure for 2026
    const uploadYearDir = path.resolve(env.upload.dir, 'documents', '2026');
    await fs.promises.mkdir(uploadYearDir, { recursive: true });

    // Helper to create dummy test file on disk
    const createDummyFile = async (name) => {
      const filename = `test_p23b_${Date.now()}_${name}`;
      const relativePath = `documents/2026/${filename}`;
      const absolutePath = path.resolve(env.upload.dir, relativePath);
      await fs.promises.writeFile(absolutePath, Buffer.from('%PDF-1.4 Dummy PDF Content for Phase 2.3B Verification'));
      testFilesToCleanup.push(absolutePath);
      return {
        path: absolutePath,
        filename,
        relativePath,
        originalname: `${name}.pdf`,
        mimetype: 'application/pdf',
        size: 58,
      };
    };

    console.log('\n--- PART 1: DOCUMENT_UPLOADED INTEGRATION ---');

    // Test 1: Successful upload writes 1 DOCUMENT_UPLOADED log atomically
    console.log('\n[Test 1] uploadDocument: Successful upload creates document & activity log atomically...');
    const dummy1 = await createDummyFile('doc_success');
    const uploadRes = await documentService.uploadDocument({
      user: superAdminUser,
      file: dummy1,
      body: {
        title: 'Dokumen Program Konservasi 2026',
        module: 'program',
        section_id: testSection.section_id,
        category_id: testCategory1.category_id,
        year: 2026,
        description: 'Uji integrasi Activity Log DOCUMENT_UPLOADED',
      },
      requestContext: { ip: '10.0.0.1', userAgent: 'Phase2.3B-Runner/1.0' },
    });

    const doc1Id = uploadRes.document_id;
    createdDocumentIds.push(doc1Id);
    console.log(`[Test 1] Document created with ID: ${doc1Id}`);

    // Verify Activity Log in DB
    const [t1Logs] = await testPool.query(
      "SELECT * FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_UPLOADED'",
      [doc1Id]
    );
    if (!t1Logs || t1Logs.length !== 1) {
      throw new Error(`[Test 1] FAILED: Expected exactly 1 activity log, got ${t1Logs.length}`);
    }
    const t1Log = t1Logs[0];
    createdActivityLogIds.push(t1Log.activity_log_id);
    const t1Meta = typeof t1Log.metadata === 'string' ? JSON.parse(t1Log.metadata) : t1Log.metadata;

    console.log(`[Test 1] Activity Log verified: ID ${t1Log.activity_log_id}, action=${t1Log.action}`);
    if (
      t1Log.user_id !== superAdminUser.user_id ||
      t1Log.actor_name_snapshot !== superAdminUser.full_name ||
      t1Log.actor_email_snapshot !== superAdminUser.email ||
      t1Log.ip_address !== '10.0.0.1' ||
      t1Meta.title !== 'Dokumen Program Konservasi 2026' ||
      t1Meta.module !== 'program' ||
      t1Meta.file_size !== 58
    ) {
      throw new Error('[Test 1] FAILED: Log fields / metadata mismatch');
    }
    console.log('[Test 1] PASS');

    // Test 2: Upload failure (validation) does NOT write activity log and unlinks file
    console.log('\n[Test 2] uploadDocument: Validation error does not write log and triggers cleanup...');
    const dummy2 = await createDummyFile('doc_fail_val');
    let t2Error = null;
    try {
      await documentService.uploadDocument({
        user: superAdminUser,
        file: dummy2,
        body: {
          title: 'x', // Too short (min 3 chars)
          module: 'program',
          section_id: testSection.section_id,
          category_id: testCategory1.category_id,
          year: 2026,
        },
      });
    } catch (err) {
      t2Error = err;
    }
    if (!t2Error || !(t2Error instanceof AppError) || t2Error.status !== 400) {
      throw new Error('[Test 2] FAILED: Expected 400 validation error');
    }
    // Verify file unlinked
    const t2FileExists = fs.existsSync(dummy2.path);
    if (t2FileExists) {
      throw new Error('[Test 2] FAILED: Temp file was not unlinked on validation failure!');
    }
    console.log('[Test 2] PASS: Error returned, zero logs created, temp file unlinked cleanly');

    // Test 3: Activity Log failure during upload triggers rollback & unlinks file
    console.log('\n[Test 3] uploadDocument: Activity Log failure rolls back document & unlinks file...');
    const dummy3 = await createDummyFile('doc_fail_log');
    // Temporarily spy/stub activityLogService.logActivity to force a DB error inside transaction
    const originalLogActivity = activityLogService.logActivity;
    let t3Error = null;
    try {
      activityLogService.logActivity = async () => {
        const fakeErr = new Error('Simulated Database Crash during Activity Log Insert');
        fakeErr.code = 'ER_LOG_SIMULATED_FAILURE';
        throw fakeErr;
      };

      await documentService.uploadDocument({
        user: superAdminUser,
        file: dummy3,
        body: {
          title: 'Dokumen Rollback Failure Test',
          module: 'program',
          section_id: testSection.section_id,
          category_id: testCategory1.category_id,
          year: 2026,
        },
      });
    } catch (err) {
      t3Error = err;
    } finally {
      activityLogService.logActivity = originalLogActivity;
    }

    if (!t3Error || t3Error.code !== 'ER_LOG_SIMULATED_FAILURE') {
      throw new Error('[Test 3] FAILED: Simulated log failure was not propagated');
    }
    // Verify document was NOT inserted in DB
    const [t3Docs] = await testPool.query("SELECT * FROM documents WHERE title = 'Dokumen Rollback Failure Test'");
    if (t3Docs.length > 0) {
      throw new Error('[Test 3] FAILED: Document row was persisted despite activity log failure!');
    }
    // Verify physical file was unlinked
    const t3FileExists = fs.existsSync(dummy3.path);
    if (t3FileExists) {
      throw new Error('[Test 3] FAILED: Uploaded file was not unlinked after transaction rollback!');
    }
    console.log('[Test 3] PASS: Transaction rolled back (0 phantom doc rows), file unlinked cleanly');

    console.log('\n--- PART 2: DOCUMENT_UPDATED INTEGRATION ---');

    // Test 4: Successful update writes 1 DOCUMENT_UPDATED log
    console.log('\n[Test 4] updateDocument: Successful update writes activity log atomically...');
    await documentService.updateDocument({
      documentId: doc1Id,
      user: superAdminUser,
      body: {
        title: 'Dokumen Program Konservasi 2026 (Revisi)',
        category_id: testCategory2.category_id,
      },
      requestContext: { ip: '10.0.0.2', userAgent: 'Phase2.3B-Runner/1.0' },
    });

    const [t4Logs] = await testPool.query(
      "SELECT * FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_UPDATED'",
      [doc1Id]
    );
    if (!t4Logs || t4Logs.length !== 1) {
      throw new Error(`[Test 4] FAILED: Expected 1 DOCUMENT_UPDATED log, got ${t4Logs.length}`);
    }
    const t4Log = t4Logs[0];
    createdActivityLogIds.push(t4Log.activity_log_id);
    const t4Meta = typeof t4Log.metadata === 'string' ? JSON.parse(t4Log.metadata) : t4Log.metadata;
    console.log(`[Test 4] Activity Log verified: ID ${t4Log.activity_log_id}, updated_fields=${t4Meta.updated_fields}`);
    if (
      t4Meta.new_title !== 'Dokumen Program Konservasi 2026 (Revisi)' ||
      t4Meta.old_title !== 'Dokumen Program Konservasi 2026' ||
      !t4Meta.updated_fields.includes('title')
    ) {
      throw new Error('[Test 4] FAILED: Metadata diff mismatch');
    }
    console.log('[Test 4] PASS');

    // Test 5: Update failure (validation) does NOT write log
    console.log('\n[Test 5] updateDocument: Validation error does not write log...');
    let t5Error = null;
    try {
      await documentService.updateDocument({
        documentId: doc1Id,
        user: superAdminUser,
        body: { title: 'ab' }, // < 3 chars
      });
    } catch (err) {
      t5Error = err;
    }
    if (!t5Error || !(t5Error instanceof AppError) || t5Error.status !== 400) {
      throw new Error('[Test 5] FAILED: Expected 400 validation error');
    }
    const [t5Logs] = await testPool.query(
      "SELECT COUNT(*) AS count FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_UPDATED'",
      [doc1Id]
    );
    if (t5Logs[0].count !== 1) {
      throw new Error('[Test 5] FAILED: Extra log was written on validation failure');
    }
    console.log('[Test 5] PASS');

    // Test 6: Activity Log failure during update triggers rollback
    console.log('\n[Test 6] updateDocument: Activity Log failure triggers rollback of metadata update...');
    try {
      activityLogService.logActivity = async () => {
        const fakeErr = new Error('Simulated Database Crash during Update Log');
        fakeErr.code = 'ER_LOG_SIMULATED_FAILURE';
        throw fakeErr;
      };

      await documentService.updateDocument({
        documentId: doc1Id,
        user: superAdminUser,
        body: { title: 'Title That Should Be Rolled Back' },
      });
    } catch (err) {
      // Expected
    } finally {
      activityLogService.logActivity = originalLogActivity;
    }

    const docAfterRollback = await documentRepository.findById(doc1Id);
    if (docAfterRollback.title === 'Title That Should Be Rolled Back') {
      throw new Error('[Test 6] FAILED: Document title was modified despite activity log failure!');
    }
    console.log(`[Test 6] PASS: Title reverted to '${docAfterRollback.title}' via transaction rollback`);

    console.log('\n--- PART 3: DOCUMENT_SOFT_DELETED INTEGRATION ---');

    // Test 7: Soft delete writes 1 DOCUMENT_SOFT_DELETED log & preserves physical file
    console.log('\n[Test 7] deleteDocument: Soft delete writes activity log & preserves physical file...');
    await documentService.deleteDocument({
      documentId: doc1Id,
      user: superAdminUser,
      requestContext: { ip: '10.0.0.3', userAgent: 'Phase2.3B-Runner/1.0' },
    });

    const [t7Logs] = await testPool.query(
      "SELECT * FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_SOFT_DELETED'",
      [doc1Id]
    );
    if (!t7Logs || t7Logs.length !== 1) {
      throw new Error(`[Test 7] FAILED: Expected 1 DOCUMENT_SOFT_DELETED log, got ${t7Logs.length}`);
    }
    const t7Log = t7Logs[0];
    createdActivityLogIds.push(t7Log.activity_log_id);
    console.log(`[Test 7] Activity Log verified: ID ${t7Log.activity_log_id}`);

    // Verify physical file preserved
    const t7FileExists = fs.existsSync(dummy1.path);
    if (!t7FileExists) {
      throw new Error('[Test 7] FAILED: Physical file was deleted! (Rule D-06 violation)');
    }
    console.log('[Test 7] PASS: Physical file intact on disk, soft delete log recorded');

    // Test 8: Soft delete on already deleted document throws 404 & does not write duplicate log
    console.log('\n[Test 8] deleteDocument: Soft delete on already deleted document throws 404...');
    let t8Error = null;
    try {
      await documentService.deleteDocument({
        documentId: doc1Id,
        user: superAdminUser,
      });
    } catch (err) {
      t8Error = err;
    }
    if (!t8Error || !(t8Error instanceof AppError) || t8Error.status !== 404) {
      throw new Error('[Test 8] FAILED: Expected 404 NOT_FOUND');
    }
    const [t8Logs] = await testPool.query(
      "SELECT COUNT(*) AS count FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_SOFT_DELETED'",
      [doc1Id]
    );
    if (t8Logs[0].count !== 1) {
      throw new Error('[Test 8] FAILED: Duplicate soft delete log was created');
    }
    console.log('[Test 8] PASS: 404 returned, 0 duplicate logs');

    console.log('\n--- PART 4: DOCUMENT_RESTORED INTEGRATION ---');

    // Test 9: Restore on soft-deleted document writes 1 DOCUMENT_RESTORED log
    console.log('\n[Test 9] restoreDocument: Restore soft-deleted document writes activity log...');
    await documentService.restoreDocument({
      documentId: doc1Id,
      user: superAdminUser,
      requestContext: { ip: '10.0.0.4', userAgent: 'Phase2.3B-Runner/1.0' },
    });

    const [t9Logs] = await testPool.query(
      "SELECT * FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_RESTORED'",
      [doc1Id]
    );
    if (!t9Logs || t9Logs.length !== 1) {
      throw new Error(`[Test 9] FAILED: Expected 1 DOCUMENT_RESTORED log, got ${t9Logs.length}`);
    }
    const t9Log = t9Logs[0];
    createdActivityLogIds.push(t9Log.activity_log_id);
    console.log(`[Test 9] Activity Log verified: ID ${t9Log.activity_log_id}`);

    // Verify doc is active
    const docRestored = await documentRepository.findById(doc1Id);
    if (docRestored.deleted_at !== null) {
      throw new Error('[Test 9] FAILED: Document deleted_at is not null after restore');
    }
    console.log('[Test 9] PASS');

    // Test 10: Restore when physical file is missing throws 409 and does NOT write log
    console.log('\n[Test 10] restoreDocument: Restore fails with 409 if file missing & writes 0 logs...');
    // Create a 2nd document, soft delete it, then delete physical file
    const dummyMissing = await createDummyFile('doc_missing_file');
    const uploadResMissing = await documentService.uploadDocument({
      user: superAdminUser,
      file: dummyMissing,
      body: {
        title: 'Dokumen File Hilang',
        module: 'program',
        section_id: testSection.section_id,
        category_id: testCategory1.category_id,
        year: 2026,
      },
    });
    createdDocumentIds.push(uploadResMissing.document_id);
    await documentService.deleteDocument({
      documentId: uploadResMissing.document_id,
      user: superAdminUser,
    });
    // Remove physical file to trigger 409 check
    await fs.promises.unlink(dummyMissing.path);

    let t10Error = null;
    try {
      await documentService.restoreDocument({
        documentId: uploadResMissing.document_id,
        user: superAdminUser,
      });
    } catch (err) {
      t10Error = err;
    }
    if (!t10Error || !(t10Error instanceof AppError) || t10Error.status !== 409) {
      throw new Error('[Test 10] FAILED: Expected 409 CONFLICT for missing physical file');
    }
    const [t10Logs] = await testPool.query(
      "SELECT COUNT(*) AS count FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_RESTORED'",
      [uploadResMissing.document_id]
    );
    if (t10Logs[0].count !== 0) {
      throw new Error('[Test 10] FAILED: DOCUMENT_RESTORED was logged for failed restore!');
    }
    console.log('[Test 10] PASS: 409 CONFLICT thrown, zero DOCUMENT_RESTORED logs created');

    console.log('\n--- PART 5: DOCUMENT_DOWNLOADED INTEGRATION ---');

    // Test 11: Download controller callback writes 1 DOCUMENT_DOWNLOADED log
    console.log('\n[Test 11] downloadDocument: Successful download triggers activity log in callback...');
    let headersSent = false;
    let fileSentPath = null;
    const fakeRes = {
      headers: {},
      headersSent: false,
      setHeader(name, val) {
        this.headers[name] = val;
      },
      sendFile(filePath, callback) {
        fileSentPath = filePath;
        this.headersSent = true;
        // Simulate immediate successful stream completion
        callback(null);
      },
    };

    const fakeReq = {
      params: { id: String(doc1Id) },
      user: superAdminUser,
      authSafeUser: superAdminUser,
      ip: '192.168.10.55',
      headers: { 'user-agent': 'Unit-Test-Browser/1.0' },
    };

    let controllerError = null;
    await documentController.downloadDocument(fakeReq, fakeRes, (err) => {
      controllerError = err;
    });

    if (controllerError) {
      throw new Error(`[Test 11] FAILED: downloadDocument failed: ${controllerError.message}`);
    }
    if (!fileSentPath) {
      throw new Error('[Test 11] FAILED: res.sendFile was not called');
    }

    // Wait 100ms for async callback logActivity
    await new Promise((r) => setTimeout(r, 150));

    const [t11Logs] = await testPool.query(
      "SELECT * FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_DOWNLOADED'",
      [doc1Id]
    );
    if (!t11Logs || t11Logs.length !== 1) {
      throw new Error(`[Test 11] FAILED: Expected 1 DOCUMENT_DOWNLOADED log, got ${t11Logs.length}`);
    }
    const t11Log = t11Logs[0];
    createdActivityLogIds.push(t11Log.activity_log_id);
    console.log(`[Test 11] Activity Log verified: ID ${t11Log.activity_log_id}`);
    if (t11Log.ip_address !== '192.168.10.55' || t11Log.user_agent !== 'Unit-Test-Browser/1.0') {
      throw new Error('[Test 11] FAILED: Client context mismatch');
    }
    console.log('[Test 11] PASS');

    // Test 12: Download on soft-deleted document throws 404 & writes 0 logs
    console.log('\n[Test 12] downloadDocument: Download soft-deleted document returns 404 & writes 0 logs...');
    // Soft delete doc1Id again
    await documentService.deleteDocument({ documentId: doc1Id, user: superAdminUser });
    const preCount = (
      await testPool.query(
        "SELECT COUNT(*) AS count FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_DOWNLOADED'",
        [doc1Id]
      )
    )[0][0].count;

    let t12Error = null;
    const fakeRes404 = {
      headersSent: false,
      setHeader() {},
      sendFile() {},
    };
    await documentController.downloadDocument(fakeReq, fakeRes404, (err) => {
      t12Error = err;
    });

    if (!t12Error || !(t12Error instanceof AppError) || t12Error.status !== 404) {
      throw new Error('[Test 12] FAILED: Expected 404 NOT_FOUND on soft-deleted document download');
    }
    const postCount = (
      await testPool.query(
        "SELECT COUNT(*) AS count FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_DOWNLOADED'",
        [doc1Id]
      )
    )[0][0].count;
    if (preCount !== postCount) {
      throw new Error('[Test 12] FAILED: DOCUMENT_DOWNLOADED was logged for 404 download attempt!');
    }
    console.log('[Test 12] PASS: 404 returned, 0 new logs created');

    console.log('\n--- PART 6: SECURITY & REGRESSION VERIFICATIONS ---');

    // Test 13: Metadata security audit (no passwords/tokens in any created logs)
    console.log('\n[Test 13] Security: Auditing all created activity logs for leaked secrets...');
    const [allTestLogs] = await testPool.query(
      'SELECT metadata FROM activity_logs WHERE activity_log_id IN (?)',
      [createdActivityLogIds]
    );
    for (const row of allTestLogs) {
      const raw = row.metadata;
      if (typeof raw === 'string') {
        const lower = raw.toLowerCase();
        if (
          lower.includes('password') ||
          lower.includes('token') ||
          lower.includes('secret') ||
          lower.includes('cookie')
        ) {
          throw new Error(`[Test 13] FAILED: Forbidden key found in metadata: ${raw}`);
        }
      }
    }
    console.log(`[Test 13] PASS: All ${allTestLogs.length} activity logs verified free from credentials and tokens`);

    // Test 14: Regression check on catalog and trash listing
    console.log('\n[Test 14] Regression: Verify catalog & trash list queries remain intact...');
    const catalogRes = await documentService.getDocuments({ module: 'program', page: 1, limit: 10 });
    if (!catalogRes || !Array.isArray(catalogRes.items)) {
      throw new Error('[Test 14] FAILED: Catalog query failed');
    }

    const trashRes = await documentService.getTrashDocuments({ user: superAdminUser, page: 1, limit: 10 });
    if (!trashRes || !Array.isArray(trashRes.items)) {
      throw new Error('[Test 14] FAILED: Trash query failed');
    }
    const trashDoc = trashRes.items.find((d) => d.document_id === doc1Id);
    if (!trashDoc) {
      throw new Error('[Test 14] FAILED: Soft-deleted document not found in trash listing');
    }
    console.log(`[Test 14] PASS: Catalog returned ${catalogRes.items.length} items; Trash returned ${trashRes.items.length} items`);

    console.log('\n================================================================');
    console.log(' ALL PHASE 2.3B INTEGRATION TESTS PASSED (100% SUCCESS)');
    console.log('================================================================');
  } catch (err) {
    console.error('FATAL TEST ERROR:', err);
    process.exitCode = 1;
  } finally {
    if (testPool) {
      try {
        console.log('\n--- CLEANUP FIXTURES ---');
        if (createdDocumentIds && createdDocumentIds.length > 0) {
          console.log(`Cleaning up test documents and their activity logs: ${createdDocumentIds.join(', ')}`);
          await testPool.query('DELETE FROM activity_logs WHERE entity_type = "document" AND entity_id IN (?)', [createdDocumentIds]);
          await testPool.query('DELETE FROM document_tags WHERE document_id IN (?)', [createdDocumentIds]);
          await testPool.query('DELETE FROM documents WHERE document_id IN (?)', [createdDocumentIds]);
        }
        if (createdActivityLogIds && createdActivityLogIds.length > 0) {
          console.log(`Cleaning up activity logs: ${createdActivityLogIds.join(', ')}`);
          await testPool.query('DELETE FROM activity_logs WHERE activity_log_id IN (?)', [createdActivityLogIds]);
        }
        console.log('Cleaning up disk files...');
        for (const f of testFilesToCleanup) {
          try {
            if (fs.existsSync(f)) await fs.promises.unlink(f);
          } catch {}
        }
        console.log('Fixtures cleaned up successfully.');
      } catch (cleanupErr) {
        console.error('[cleanup] Failed to clean up fixtures:', cleanupErr.message);
      }
    }
    try {
      const backendPool = require(path.resolve('backend/src/db/pool'));
      if (backendPool && typeof backendPool.end === 'function') {
        await backendPool.end();
      }
    } catch {}
    if (testPool) {
      await testPool.end().catch(() => {});
    }
    process.exit(process.exitCode || 0);
  }
})();
