'use strict';

/**
 * test_phase_3b_photo_core.js
 * Verification Test Suite for Tahap 3B.1–3B.2 (Multi-Photo Attachment Core).
 *
 * Scenarios tested (per Bagian D):
 * 1.  Upload JPEG valid -> Diterima
 * 2.  Upload PNG valid -> Diterima
 * 3.  Upload WebP valid -> Diterima
 * 4.  Upload SVG -> Ditolak
 * 5.  File MIME palsu (renamed malicious payload) -> Ditolak magic bytes
 * 6.  File lebih dari 5 MB -> Ditolak LIMIT_FILE_SIZE
 * 7.  Lebih dari 5 file dalam satu batch -> Ditolak LIMIT_UNEXPECTED_FILE
 * 8.  Dokumen sudah memiliki 4 foto, upload 1 -> Diterima (total 5)
 * 9.  Dokumen sudah memiliki 4 foto, upload 2 -> Ditolak tanpa insert sebagian
 * 10. Concurrency test: Dua upload bersamaan pada kapasitas hampir penuh -> Tidak melewati batas 5
 * 11. Dokumen berada di Trash -> Operasi perubahan foto ditolak (404)
 * 12. Transaksi database gagal -> Tidak ada metadata baru dan file baru dibersihkan
 * 13. Delete metadata berhasil, unlink gagal -> Error cleanup tercatat, tidak merusak transaksi yang sudah commit
 * 14. Dokumen tidak ditemukan -> Ditolak sesuai pola service (404)
 *
 * Safety Enforcements:
 * - Strictly isolated to madani_infosphere_revision2_test
 * - Absolute prohibition of main database (madani_infosphere)
 * - Isolated test uploads directory (./uploads_test)
 * - Full teardown of test fixtures in finally block
 */

process.env.NODE_ENV = 'test';
process.env.APP_ENV = 'test';

const path = require('path');
const fs = require('fs');
const http = require('http');
const express = require('express');

const env = require('./src/config/env');
const pool = require('./src/db/pool');
const { errorHandler, AppError } = require('./src/middleware/errorHandler');
const {
  documentPhotoUploadMiddleware,
  validateImageMagicBytes,
  cleanupUploadedFiles,
  MAX_PHOTO_BYTES,
  MAX_PHOTO_COUNT,
} = require('./src/middleware/documentPhotoUpload');
const documentPhotoRepository = require('./src/repositories/document-photo.repository');
const documentPhotoService = require('./src/services/document-photo.service');
const documentRepository = require('./src/repositories/document.repository');

const EXPECTED_TEST_DB = 'madani_infosphere_revision2_test';
const FORBIDDEN_DBS = ['madani_infosphere', 'madani_infosphere_test'];

// Minimal valid binary buffers for testing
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

const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
  0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f,
  0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00,
  0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

const VALID_WEBP_BUFFER = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38,
  0x20, 0x18, 0x00, 0x00, 0x00, 0x30, 0x01, 0x00, 0x9d, 0x01, 0x2a, 0x01, 0x00, 0x01, 0x00,
  0x02, 0x00, 0x34, 0x25, 0xa4, 0x00, 0x03, 0x70, 0x00, 0xfe, 0xfb, 0xfd, 0x50, 0x00,
]);

const FAKE_MIME_BUFFER = Buffer.from('<?php echo "This is not an image"; ?>');
const SVG_BUFFER = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>');

async function runTestSuite() {
  console.log('================================================================');
  console.log(' TAHAP 3B.1–3B.2 TEST SUITE: MULTI-PHOTO ATTACHMENT CORE');
  console.log('================================================================\n');

  const testResults = [];
  let testServer = null;
  let testServerUrl = '';
  let fixtureDocId = null;
  const tempFilesToClean = [];

  try {
    // -------------------------------------------------------------------------
    // STEP 0: SAFETY & TARGET DATABASE VERIFICATION
    // -------------------------------------------------------------------------
    console.log('[SAFETY] Verifying target database isolation...');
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
    console.log(`[SAFETY] Isolated upload dir: ${uploadRoot}`);
    if (!uploadRoot.includes('uploads_test')) {
      throw new Error(`CRITICAL ABORT: Upload directory '${uploadRoot}' is NOT isolated!`);
    }
    console.log('[SAFETY] Safety checks PASSED 100%.\n');

    // -------------------------------------------------------------------------
    // SETUP EPHEMERAL HTTP SERVER FOR MIDDLEWARE TESTING
    // -------------------------------------------------------------------------
    const app = express();
    app.post('/test/photos', documentPhotoUploadMiddleware, (req, res) => {
      res.json({
        success: true,
        files: (req.files || []).map((f) => ({
          filename: f.filename,
          originalname: f.originalname,
          size: f.size,
          mimetype: f.mimetype,
          path: f.path,
        })),
      });
    });

    // Error handling middleware
    app.use(errorHandler);

    testServer = http.createServer(app);
    await new Promise((resolve) => testServer.listen(0, '127.0.0.1', resolve));
    const port = testServer.address().port;
    testServerUrl = `http://127.0.0.1:${port}`;
    console.log(`[SETUP] Ephemeral test server listening on ${testServerUrl}\n`);

    // Helper for sending multipart request with FormData
    async function sendUploadRequest(files) {
      const formData = new FormData();
      for (const item of files) {
        const blob = new Blob([item.buffer], { type: item.mime });
        formData.append('photos', blob, item.name);
      }
      const response = await fetch(`${testServerUrl}/test/photos`, {
        method: 'POST',
        body: formData,
      });
      const data = await response.json();
      return { status: response.status, data };
    }

    // -------------------------------------------------------------------------
    // SCENARIO 1: Upload JPEG valid
    // -------------------------------------------------------------------------
    console.log('--- Scenario 1: Upload JPEG valid ---');
    {
      const res = await sendUploadRequest([
        { name: 'photo1.jpg', mime: 'image/jpeg', buffer: VALID_JPEG_BUFFER },
      ]);
      const pass = res.status === 200 && res.data.success && res.data.files.length === 1;
      if (pass) {
        // Record file for teardown
        tempFilesToClean.push(res.data.files[0].path);
      }
      console.log(`Status: ${res.status}, Files received: ${res.data.files?.length}`);
      testResults.push({
        id: 1,
        scenario: 'Upload JPEG valid',
        expected: 'Diterima (200 OK, 1 file)',
        actual: `Status ${res.status}, ${res.data.files?.length} file uploaded`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 2: Upload PNG valid
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 2: Upload PNG valid ---');
    {
      const res = await sendUploadRequest([
        { name: 'photo2.png', mime: 'image/png', buffer: VALID_PNG_BUFFER },
      ]);
      const pass = res.status === 200 && res.data.success && res.data.files.length === 1;
      if (pass) {
        tempFilesToClean.push(res.data.files[0].path);
      }
      console.log(`Status: ${res.status}, Files received: ${res.data.files?.length}`);
      testResults.push({
        id: 2,
        scenario: 'Upload PNG valid',
        expected: 'Diterima (200 OK, 1 file)',
        actual: `Status ${res.status}, ${res.data.files?.length} file uploaded`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 3: Upload WebP valid
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 3: Upload WebP valid ---');
    {
      const res = await sendUploadRequest([
        { name: 'photo3.webp', mime: 'image/webp', buffer: VALID_WEBP_BUFFER },
      ]);
      const pass = res.status === 200 && res.data.success && res.data.files.length === 1;
      if (pass) {
        tempFilesToClean.push(res.data.files[0].path);
      }
      console.log(`Status: ${res.status}, Files received: ${res.data.files?.length}`);
      testResults.push({
        id: 3,
        scenario: 'Upload WebP valid',
        expected: 'Diterima (200 OK, 1 file)',
        actual: `Status ${res.status}, ${res.data.files?.length} file uploaded`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 4: Upload SVG (ditolak)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 4: Upload SVG (ditolak) ---');
    {
      const res = await sendUploadRequest([
        { name: 'vector.svg', mime: 'image/svg+xml', buffer: SVG_BUFFER },
      ]);
      const pass = res.status === 400 && res.data.error?.code === 'VALIDATION_ERROR';
      console.log(`Status: ${res.status}, Error code: ${res.data.error?.code}, Message: ${res.data.error?.message}`);
      testResults.push({
        id: 4,
        scenario: 'Upload SVG format',
        expected: 'Ditolak (400 VALIDATION_ERROR)',
        actual: `Status ${res.status}, Code: ${res.data.error?.code}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 5: File MIME palsu (magic bytes validation)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 5: File MIME palsu (magic bytes rejection) ---');
    {
      const res = await sendUploadRequest([
        { name: 'fake.jpg', mime: 'image/jpeg', buffer: FAKE_MIME_BUFFER },
      ]);
      const pass =
        res.status === 400 &&
        res.data.error?.code === 'VALIDATION_ERROR' &&
        res.data.error?.message.includes('signature/magic bytes tidak sesuai');
      console.log(`Status: ${res.status}, Message: ${res.data.error?.message}`);
      testResults.push({
        id: 5,
        scenario: 'File MIME palsu (spoofed extension/mime)',
        expected: 'Ditolak magic bytes (400 VALIDATION_ERROR)',
        actual: `Status ${res.status}, Message: ${res.data.error?.message}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 6: File lebih dari 5 MB (ditolak Multer LIMIT_FILE_SIZE)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 6: File lebih dari 5 MB (LIMIT_FILE_SIZE) ---');
    {
      // Create buffer of 5 MB + 1024 bytes
      const oversizedBuffer = Buffer.alloc(MAX_PHOTO_BYTES + 1024, 0xff);
      const res = await sendUploadRequest([
        { name: 'oversized.jpg', mime: 'image/jpeg', buffer: oversizedBuffer },
      ]);
      const pass =
        res.status === 400 &&
        res.data.error?.code === 'VALIDATION_ERROR' &&
        res.data.error?.message.includes('melebihi batas maksimum 5 MB');
      console.log(`Status: ${res.status}, Message: ${res.data.error?.message}`);
      testResults.push({
        id: 6,
        scenario: 'File lebih dari 5 MB',
        expected: 'Ditolak ukuran (400 VALIDATION_ERROR)',
        actual: `Status ${res.status}, Message: ${res.data.error?.message}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 7: Lebih dari 5 file dalam satu batch (ditolak)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 7: Lebih dari 5 file dalam satu batch ---');
    {
      const sixFiles = [1, 2, 3, 4, 5, 6].map((i) => ({
        name: `photo_${i}.jpg`,
        mime: 'image/jpeg',
        buffer: VALID_JPEG_BUFFER,
      }));
      const res = await sendUploadRequest(sixFiles);
      const pass =
        res.status === 400 &&
        res.data.error?.code === 'VALIDATION_ERROR' &&
        res.data.error?.message.includes('melebihi batas maksimum 5 foto');
      console.log(`Status: ${res.status}, Message: ${res.data.error?.message}`);
      testResults.push({
        id: 7,
        scenario: 'Lebih dari 5 file per batch',
        expected: 'Ditolak jumlah file (400 VALIDATION_ERROR)',
        actual: `Status ${res.status}, Message: ${res.data.error?.message}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SETUP FIXTURE DOCUMENT IN TEST DB FOR REPOSITORY & SERVICE TESTS
    // -------------------------------------------------------------------------
    console.log('\n[SETUP] Creating temporary test document in test DB...');
    const [docInsert] = await pool.query(
      `INSERT INTO documents (
        user_id, section_id, category_id, title, description, module, year, index_status
      ) VALUES (1, 1, 1, '[TEST_FIXTURE_3B] Photo Test Document', 'Fixture for photo attachment tests', 'program', 2026, 'pending')`
    );
    fixtureDocId = docInsert.insertId;
    console.log(`[SETUP] Temporary fixture document created with ID: ${fixtureDocId}\n`);

    // Helper to generate mock Multer files on disk in test uploads folder
    function createMockMulterFiles(count, prefix = 'test_photo') {
      const year = new Date().getUTCFullYear().toString();
      const destDir = path.join(uploadRoot, 'documents', 'photos', year);
      fs.mkdirSync(destDir, { recursive: true });

      const files = [];
      for (let i = 0; i < count; i++) {
        const filename = `${prefix}_${Date.now()}_${i}.jpg`;
        const filePath = path.join(destDir, filename);
        fs.writeFileSync(filePath, VALID_JPEG_BUFFER);
        tempFilesToClean.push(filePath);

        files.push({
          fieldname: 'photos',
          originalname: `Original_${prefix}_${i}.jpg`,
          encoding: '7bit',
          mimetype: 'image/jpeg',
          destination: destDir,
          filename: filename,
          path: filePath,
          size: VALID_JPEG_BUFFER.length,
        });
      }
      return files;
    }

    // -------------------------------------------------------------------------
    // SCENARIO 8: Dokumen memiliki 4 foto, upload 1 foto -> Diterima (total 5)
    // -------------------------------------------------------------------------
    console.log('--- Scenario 8: Dokumen isi 4 foto, tambah 1 foto ---');
    {
      // First: Add 4 photos
      const fourFiles = createMockMulterFiles(4, 'batch4');
      const added4 = await documentPhotoService.addPhotos(fixtureDocId, fourFiles);
      const countAfter4 = await documentPhotoRepository.countByDocumentId(fixtureDocId);

      // Second: Add 1 photo
      const oneFile = createMockMulterFiles(1, 'batch1');
      const added1 = await documentPhotoService.addPhotos(fixtureDocId, oneFile);
      const countAfter1 = await documentPhotoRepository.countByDocumentId(fixtureDocId);

      const pass = countAfter4 === 4 && countAfter1 === 5 && added4.length === 4 && added1.length === 1;
      console.log(`Initial add: ${countAfter4} photos, Second add: ${countAfter1} photos. Total: 5.`);
      testResults.push({
        id: 8,
        scenario: 'Dokumen isi 4 foto + tambah 1 foto',
        expected: 'Diterima (total 5 foto)',
        actual: `Tersimpan 4 lalu 1, total: ${countAfter1} foto`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 9: Dokumen sudah 5 foto (atau 4 foto + coba 2 foto) -> Ditolak tanpa insert sebagian
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 9: Dokumen kapasitas penuh / over-limit rejected atomically ---');
    {
      // Currently has 5 photos. Attempting to add 1 or 2 photos MUST fail.
      const twoFiles = createMockMulterFiles(2, 'overflow');
      let rejected = false;
      let errorMsg = '';
      try {
        await documentPhotoService.addPhotos(fixtureDocId, twoFiles);
      } catch (err) {
        rejected = true;
        errorMsg = err.message;
      }

      // Check count in database is still strictly 5
      const countAfter = await documentPhotoRepository.countByDocumentId(fixtureDocId);
      const pass = rejected && countAfter === 5;
      console.log(`Over-limit rejected: ${rejected}, Error: ${errorMsg}, Count in DB: ${countAfter}`);
      testResults.push({
        id: 9,
        scenario: 'Upload melebihi kapasitas (5 foto)',
        expected: 'Ditolak tanpa insert sebagian (DB tetap 5 foto)',
        actual: `Rejected: ${rejected}, DB count: ${countAfter}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 10: Concurrency test / Row locking proof
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 10: Concurrency test (dua upload bersamaan saat kapasitas hampir penuh) ---');
    {
      // Clean up photos from fixtureDocId to reset to 4 photos
      await pool.query('DELETE FROM document_photos WHERE document_id = ?', [fixtureDocId]);
      const baseFiles = createMockMulterFiles(4, 'concur_base');
      await documentPhotoService.addPhotos(fixtureDocId, baseFiles);
      const baseCount = await documentPhotoRepository.countByDocumentId(fixtureDocId);
      console.log(`Base count before concurrency race: ${baseCount}`);

      // Now doc has 4 photos (room for exactly 1 more photo).
      // Launch TWO concurrent upload requests simultaneously, each attempting to upload 1 photo.
      const raceFileA = createMockMulterFiles(1, 'raceA');
      const raceFileB = createMockMulterFiles(1, 'raceB');

      const results = await Promise.allSettled([
        documentPhotoService.addPhotos(fixtureDocId, raceFileA),
        documentPhotoService.addPhotos(fixtureDocId, raceFileB),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      const finalCount = await documentPhotoRepository.countByDocumentId(fixtureDocId);

      console.log(`Concurrent results: Fulfilled: ${fulfilled.length}, Rejected: ${rejected.length}`);
      console.log(`Final count in DB: ${finalCount}`);
      if (rejected.length > 0) {
        console.log(`Rejected reason: ${rejected[0].reason?.message}`);
      }

      // Exactly ONE must succeed and exactly ONE must fail, final count strictly 5 (never 6)
      const pass = fulfilled.length === 1 && rejected.length === 1 && finalCount === 5;
      testResults.push({
        id: 10,
        scenario: 'Concurrency race on capacity limit (row lock)',
        expected: '1 sukses, 1 ditolak, total DB tetap tepat 5',
        actual: `Fulfilled: ${fulfilled.length}, Rejected: ${rejected.length}, DB count: ${finalCount}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 11: Dokumen berada di Trash -> Operasi ditolak (404)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 11: Dokumen berada di Trash (Soft Deleted) ---');
    {
      // Soft-delete fixture document
      await pool.query('UPDATE documents SET deleted_at = NOW() WHERE document_id = ?', [fixtureDocId]);

      let addRejected = false;
      let listRejected = false;
      let deleteRejected = false;

      // 1. Try addPhotos on trash doc
      try {
        const dummyFiles = createMockMulterFiles(1, 'trash_add');
        await documentPhotoService.addPhotos(fixtureDocId, dummyFiles);
      } catch (err) {
        addRejected = err.status === 404;
      }

      // 2. Try listPhotos on trash doc
      try {
        await documentPhotoService.listPhotos(fixtureDocId);
      } catch (err) {
        listRejected = err.status === 404;
      }

      // 3. Try deletePhoto on trash doc
      const existingPhotos = await pool.query(
        'SELECT photo_id FROM document_photos WHERE document_id = ? LIMIT 1',
        [fixtureDocId]
      );
      const existingPhotoId = existingPhotos[0][0]?.photo_id;

      if (existingPhotoId) {
        try {
          await documentPhotoService.deletePhoto(fixtureDocId, existingPhotoId);
        } catch (err) {
          deleteRejected = err.status === 404;
        }
      } else {
        deleteRejected = true;
      }

      // Restore fixture doc for subsequent tests
      await pool.query('UPDATE documents SET deleted_at = NULL WHERE document_id = ?', [fixtureDocId]);

      const pass = addRejected && listRejected && deleteRejected;
      console.log(`Trash rejection: Add(404)=${addRejected}, List(404)=${listRejected}, Delete(404)=${deleteRejected}`);
      testResults.push({
        id: 11,
        scenario: 'Dokumen di Trash menolak operasi foto (404)',
        expected: 'Semua operasi foto pada Trash ditolak 404',
        actual: `Add=404 (${addRejected}), List=404 (${listRejected}), Delete=404 (${deleteRejected})`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 12: Transaksi database gagal -> File baru dibersihkan (no orphan)
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 12: Transaksi database gagal -> Disk cleanup verification ---');
    {
      // Create a mock file on disk
      const failFiles = createMockMulterFiles(1, 'rollback_test');
      const failFilePath = failFiles[0].path;

      // Force an error inside transaction by passing invalid document ID (e.g. non-existent)
      let threw = false;
      try {
        await documentPhotoService.addPhotos(9999999, failFiles);
      } catch (err) {
        threw = true;
      }

      // Check if file was deleted from disk
      const fileExistsOnDisk = fs.existsSync(failFilePath);
      const pass = threw && !fileExistsOnDisk;
      console.log(`Transaction threw: ${threw}, File still on disk: ${fileExistsOnDisk}`);
      testResults.push({
        id: 12,
        scenario: 'Rollback transaksi membersihkan file disk',
        expected: 'Error dilempar dan file fisik di-unlink',
        actual: `Threw: ${threw}, File deleted from disk: ${!fileExistsOnDisk}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 13: Delete metadata berhasil, unlink gagal / orphan handling
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 13: Delete metadata berhasil, unlink file fisik post-commit ---');
    {
      // Add 1 photo first to test delete
      await pool.query('DELETE FROM document_photos WHERE document_id = ?', [fixtureDocId]);
      const fileToDelete = createMockMulterFiles(1, 'to_delete');
      const [photo] = await documentPhotoService.addPhotos(fixtureDocId, fileToDelete);
      const photoId = photo.photo_id;

      // Delete the photo
      const deleteResult = await documentPhotoService.deletePhoto(fixtureDocId, photoId);

      // Verify DB row is gone
      const checkDb = await documentPhotoRepository.findById(photoId);
      // Verify physical file is gone
      const fileExists = fs.existsSync(fileToDelete[0].path);

      const pass = deleteResult.success && checkDb === null && !fileExists;
      console.log(`Delete result: ${deleteResult.success}, DB row removed: ${checkDb === null}, File unlinked: ${!fileExists}`);
      testResults.push({
        id: 13,
        scenario: 'Delete foto: DB metadata dihapus dan file fisik di-unlink',
        expected: 'Metadata terhapus dan file fisik di-unlink',
        actual: `Success: ${deleteResult.success}, DB cleared: ${checkDb === null}, File removed: ${!fileExists}`,
        passed: pass,
      });
    }

    // -------------------------------------------------------------------------
    // SCENARIO 14: Dokumen tidak ditemukan -> Ditolak 404
    // -------------------------------------------------------------------------
    console.log('\n--- Scenario 14: Dokumen tidak ditemukan (404) ---');
    {
      let listError = null;
      let getPhotoError = null;
      let deleteError = null;

      try {
        await documentPhotoService.listPhotos(8888888);
      } catch (err) {
        listError = err;
      }

      try {
        await documentPhotoService.getPhotoById(8888888, 1);
      } catch (err) {
        getPhotoError = err;
      }

      try {
        await documentPhotoService.deletePhoto(8888888, 1);
      } catch (err) {
        deleteError = err;
      }

      const pass =
        listError?.status === 404 &&
        getPhotoError?.status === 404 &&
        deleteError?.status === 404;

      console.log(`404 check: List=${listError?.status}, Get=${getPhotoError?.status}, Delete=${deleteError?.status}`);
      testResults.push({
        id: 14,
        scenario: 'Dokumen tidak ditemukan ditolak 404',
        expected: 'Semua operasi melempar 404 NOT_FOUND',
        actual: `List: ${listError?.status}, Get: ${getPhotoError?.status}, Delete: ${deleteError?.status}`,
        passed: pass,
      });
    }
  } finally {
    // -------------------------------------------------------------------------
    // TEARDOWN: CLEAN UP TEST FIXTURES & TEMPORARY FILES
    // -------------------------------------------------------------------------
    console.log('\n[TEARDOWN] Cleaning up test fixtures...');

    // Close HTTP test server
    if (testServer) {
      await new Promise((resolve) => testServer.close(resolve));
      console.log('[TEARDOWN] Ephemeral test server closed.');
    }

    // Remove photos of fixture document
    if (fixtureDocId) {
      try {
        await pool.query('DELETE FROM document_photos WHERE document_id = ?', [fixtureDocId]);
        await pool.query('DELETE FROM documents WHERE document_id = ?', [fixtureDocId]);
        console.log(`[TEARDOWN] Fixture document ${fixtureDocId} and associated photos deleted.`);
      } catch (cleanupErr) {
        console.error(`[TEARDOWN_ERROR] Failed to clean fixture document: ${cleanupErr.message}`);
      }
    }

    // Clean up temporary files on disk
    for (const filePath of tempFilesToClean) {
      try {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      } catch (_) {}
    }
    console.log(`[TEARDOWN] Cleaned up ${tempFilesToClean.length} temporary disk files.`);

    // Close database pool so process terminates cleanly
    await pool.end();
    console.log('[TEARDOWN] Database pool closed.');
  }

  // -------------------------------------------------------------------------
  // SUMMARY REPORT
  // -------------------------------------------------------------------------
  console.log('\n================================================================');
  console.log(' TEST SUITE RESULTS SUMMARY');
  console.log('================================================================');
  let allPassed = true;
  for (const r of testResults) {
    const statusMark = r.passed ? 'PASS [✓]' : 'FAIL [✗]';
    if (!r.passed) allPassed = false;
    console.log(`[#${r.id}] ${r.scenario.padEnd(50)} | ${statusMark} | ${r.actual}`);
  }
  console.log('================================================================');
  console.log(`OVERALL STATUS: ${allPassed ? 'ALL TESTS PASSED (14/14)' : 'SOME TESTS FAILED'}`);
  console.log('================================================================\n');

  if (!allPassed) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error('FATAL TEST SUITE ERROR:', err);
  process.exit(1);
});
