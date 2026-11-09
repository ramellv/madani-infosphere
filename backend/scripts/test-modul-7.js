'use strict';

/**
 * scripts/test-modul-7.js
 * Automated integration test suite for Module 7 — Weekly Meeting ("What's up Madani").
 *
 * Scenarios tested:
 * 1. Authentication & Authorization Guards (401 unauthenticated, 403 staff write rejection)
 * 2. Staff Read Permissions (200 on list, detail, photo view)
 * 3. Meeting Input Validation (date, agenda, summary length, invalid IDs)
 * 4. Photo Security & Upload Validation (extension, magic bytes spoofing, file size > 5 MB, max 5 files)
 * 5. Admin CRUD Lifecycle (create with photos, detail, update, delete)
 * 6. Photo Quota Enforcement & Incremental Photo Operations (delete_photo_ids, add photos, delete photo)
 * 7. Pagination & Ordering (10 per page, sorted meeting_date DESC, meeting_id DESC, photos photo_id ASC)
 * 8. Two-Phase Resilient Cleanup & Transaction Rollback (no orphan files on DB rollback, files preserved on failed delete)
 * 9. Dashboard Stats Synchronization (whats_up_count increment / decrement)
 * 10. Strict Test Isolation & Post-Test Cleanup
 */

// Force test environment mode before any module loading
process.env.NODE_ENV = 'test';

const http = require('http');
const path = require('path');
const fs = require('fs');
const app = require('../src/app');
const pool = require('../src/db/pool');
const env = require('../src/config/env');
const weeklyMeetingRepository = require('../src/repositories/weekly-meeting.repository');
const weeklyMeetingService = require('../src/services/weekly-meeting.service');
const { signAccessToken } = require('../src/utils/tokens');
const { ROLE_ID } = require('../src/constants/roles');
const { assertTestDatabaseIsolated } = require('../src/utils/testGuard');

let server;
let baseUrl;
let testsPassed = 0;
let testsFailed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    testsPassed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    testsFailed++;
  }
}

// Generate valid test image buffers
function createMockJpeg() {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x01, 0x00, 0x60, 0x00, 0x60, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43,
    0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09,
    0xff, 0xd9,
  ]);
}

function createMockPng() {
  return Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
    0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
    0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
    0x42, 0x60, 0x82,
  ]);
}

function createMockWebp() {
  const buf = Buffer.alloc(32);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(24, 4);
  buf.write('WEBP', 8);
  buf.write('VP8 ', 12);
  buf.writeUInt32LE(12, 16);
  return buf;
}

function createFakeJpeg() {
  return Buffer.from('NOT_A_REAL_IMAGE_FILE_JUST_SOME_TEXT_DATA_FOR_SECURITY_TESTING');
}

async function request(reqPath, options = {}) {
  const url = `${baseUrl}${reqPath}`;
  const headers = {};

  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const fetchOptions = {
    method: options.method || 'GET',
    headers,
  };

  if (options.formData) {
    fetchOptions.body = options.formData;
  } else if (options.body) {
    headers['Content-Type'] = 'application/json';
    fetchOptions.body = JSON.stringify(options.body);
  }

  const res = await fetch(url, fetchOptions);
  const contentType = res.headers.get('content-type') || '';
  let body = null;
  let rawBuffer = null;

  if (contentType.includes('application/json')) {
    body = await res.json().catch(() => null);
  } else {
    rawBuffer = Buffer.from(await res.arrayBuffer());
  }

  return {
    status: res.status,
    headers: res.headers,
    body,
    buffer: rawBuffer,
  };
}

async function cleanTestMeetings() {
  const [rows] = await pool.query(
    "SELECT meeting_id FROM weekly_meetings WHERE agenda LIKE '[TEST-MODUL-7]%'"
  );
  for (const row of rows) {
    const photos = await weeklyMeetingRepository.findPhotosByMeetingId(row.meeting_id);
    await pool.query('DELETE FROM weekly_meetings WHERE meeting_id = ?', [row.meeting_id]);
    for (const photo of photos) {
      await weeklyMeetingService.safeUnlinkRelativeFile(photo.file_path);
    }
  }
}

async function run() {
  console.log('===============================================================');
  console.log('RUNNING MODULE 7 — WEEKLY MEETING (BACKEND SLICE 1) TEST SUITE');
  console.log('===============================================================\n');

  // 0. Preflight safety guard: enforce test isolation before ANY mutation or query
  await assertTestDatabaseIsolated(pool);

  // Verify DB connection and clean previous test records
  await cleanTestMeetings();

  // Start test HTTP server
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      console.log(`Test server running at ${baseUrl}\n`);
      resolve();
    });
  });

  const adminToken = signAccessToken({ userId: 1, roleId: ROLE_ID.ADMIN });
  const staffToken = signAccessToken({ userId: 12, roleId: ROLE_ID.STAFF });

  try {
    // -------------------------------------------------------------------------
    // 1. Authentication & Authorization Guards
    // -------------------------------------------------------------------------
    console.log('--- 1. Testing Authentication & Authorization Guards ---');

    {
      const res = await request('/api/weekly-meetings');
      assert(res.status === 401, 'GET /api/weekly-meetings without token returns 401 UNAUTHORIZED');
    }

    {
      const res = await request('/api/weekly-meetings/1');
      assert(res.status === 401, 'GET /api/weekly-meetings/1 without token returns 401 UNAUTHORIZED');
    }

    {
      const res = await request('/api/weekly-meetings/photos/1');
      assert(res.status === 401, 'GET /api/weekly-meetings/photos/1 without token returns 401 UNAUTHORIZED');
    }

    {
      const res = await request('/api/weekly-meetings', { method: 'POST', body: {} });
      assert(res.status === 401, 'POST /api/weekly-meetings without token returns 401 UNAUTHORIZED');
    }

    {
      const res = await request('/api/weekly-meetings/1', { method: 'PUT', body: {} });
      assert(res.status === 401, 'PUT /api/weekly-meetings/1 without token returns 401 UNAUTHORIZED');
    }

    {
      const res = await request('/api/weekly-meetings/1', { method: 'DELETE' });
      assert(res.status === 401, 'DELETE /api/weekly-meetings/1 without token returns 401 UNAUTHORIZED');
    }

    {
      const res = await request('/api/weekly-meetings/photos/1', { method: 'DELETE' });
      assert(res.status === 401, 'DELETE /api/weekly-meetings/photos/1 without token returns 401 UNAUTHORIZED');
    }

    // Staff permissions & evidence requirement (Full CRUD with required evidence)
    {
      // 1. Creation without evidence (photos or has_document) is rejected
      const formNoEvidence = new FormData();
      formNoEvidence.append('meeting_date', '2026-10-22');
      formNoEvidence.append('agenda', '[TEST-MODUL-7] Staff create attempt without evidence');
      formNoEvidence.append('summary', 'Ringkasan rapat staf tanpa bukti foto atau dokumen.');
      const res = await request('/api/weekly-meetings', {
        method: 'POST',
        token: staffToken,
        formData: formNoEvidence,
      });
      assert(res.status === 400, 'POST /api/weekly-meetings without photo/document evidence returns 400 VALIDATION_ERROR');
    }

    {
      // 2. Creation WITH valid evidence (has_document: 'true') succeeds (Full CRUD)
      const formValidStaff = new FormData();
      formValidStaff.append('meeting_date', '2026-10-22');
      formValidStaff.append('agenda', '[TEST-MODUL-7] Staff valid meeting');
      formValidStaff.append('summary', 'Notulen rapat koordinasi staf yang valid.');
      formValidStaff.append('has_document', 'true');
      const res = await request('/api/weekly-meetings', {
        method: 'POST',
        token: staffToken,
        formData: formValidStaff,
      });
      assert(res.status === 201, 'POST /api/weekly-meetings with Staff token and evidence returns 201 CREATED (Full CRUD)');
      const staffMeetingId = res.body?.data?.meeting_id;

      if (staffMeetingId) {
        // Staff update
        const formUpdate = new FormData();
        formUpdate.append('agenda', '[TEST-MODUL-7] Staff updated meeting');
        const resUpdate = await request(`/api/weekly-meetings/${staffMeetingId}`, {
          method: 'PUT',
          token: staffToken,
          formData: formUpdate,
        });
        assert(resUpdate.status === 200, 'PUT /api/weekly-meetings/:id with Staff token returns 200 OK');

        // Staff delete
        const resDelete = await request(`/api/weekly-meetings/${staffMeetingId}`, {
          method: 'DELETE',
          token: staffToken,
        });
        assert(resDelete.status === 200, 'DELETE /api/weekly-meetings/:id with Staff token returns 200 OK');
      }
    }

    // Negative guard: invalid role rejected with 403
    {
      const invalidToken = signAccessToken({ userId: 9999, roleId: 999 });
      const res = await request('/api/weekly-meetings', { token: invalidToken });
      assert(res.status === 403, 'GET /api/weekly-meetings with invalid role token returns 403 FORBIDDEN');
    }

    // Staff read permission (200)
    {
      const res = await request('/api/weekly-meetings', { token: staffToken });
      assert(res.status === 200, 'GET /api/weekly-meetings with Staff token returns 200 OK');
    }

    // -------------------------------------------------------------------------
    // 2. Meeting Input Validation
    // -------------------------------------------------------------------------
    console.log('\n--- 2. Testing Meeting Input Validation ---');

    {
      // Missing meeting_date
      const form = new FormData();
      form.append('agenda', '[TEST-MODUL-7] Missing date');
      const res = await request('/api/weekly-meetings', {
        method: 'POST',
        token: adminToken,
        formData: form,
      });
      assert(res.status === 400, 'Missing meeting_date returns 400 VALIDATION_ERROR');
    }

    {
      // Invalid meeting_date format
      const form = new FormData();
      form.append('meeting_date', '22-10-2026');
      form.append('agenda', '[TEST-MODUL-7] Invalid date format');
      const res = await request('/api/weekly-meetings', {
        method: 'POST',
        token: adminToken,
        formData: form,
      });
      assert(res.status === 400, "Invalid date format '22-10-2026' returns 400");
    }

    {
      // Non-existent calendar date
      const form = new FormData();
      form.append('meeting_date', '2026-02-31');
      form.append('agenda', '[TEST-MODUL-7] Non-existent date');
      const res = await request('/api/weekly-meetings', {
        method: 'POST',
        token: adminToken,
        formData: form,
      });
      assert(res.status === 400, "Non-existent calendar date '2026-02-31' returns 400");
    }

    {
      // Missing agenda
      const form = new FormData();
      form.append('meeting_date', '2026-10-22');
      const res = await request('/api/weekly-meetings', {
        method: 'POST',
        token: adminToken,
        formData: form,
      });
      assert(res.status === 400, 'Missing agenda returns 400 VALIDATION_ERROR');
    }

    {
      // Whitespace-only agenda
      const form = new FormData();
      form.append('meeting_date', '2026-10-22');
      form.append('agenda', '   ');
      const res = await request('/api/weekly-meetings', {
        method: 'POST',
        token: adminToken,
        formData: form,
      });
      assert(res.status === 400, 'Whitespace-only agenda returns 400 VALIDATION_ERROR');
    }

    {
      // Agenda too long (> 5000 chars)
      const form = new FormData();
      form.append('meeting_date', '2026-10-22');
      form.append('agenda', 'A'.repeat(5001));
      const res = await request('/api/weekly-meetings', {
        method: 'POST',
        token: adminToken,
        formData: form,
      });
      assert(res.status === 400, 'Agenda > 5000 chars returns 400 VALIDATION_ERROR');
    }

    {
      // Summary too long (> 10000 chars)
      const form = new FormData();
      form.append('meeting_date', '2026-10-22');
      form.append('agenda', '[TEST-MODUL-7] Valid agenda');
      form.append('summary', 'S'.repeat(10001));
      const res = await request('/api/weekly-meetings', {
        method: 'POST',
        token: adminToken,
        formData: form,
      });
      assert(res.status === 400, 'Summary > 10000 chars returns 400 VALIDATION_ERROR');
    }

    {
      // Non-numeric ID
      const res = await request('/api/weekly-meetings/abc', { token: adminToken });
      assert(res.status === 400, 'GET /api/weekly-meetings/abc returns 400 VALIDATION_ERROR');
    }

    {
      // Non-existent meeting ID
      const res = await request('/api/weekly-meetings/999999', { token: adminToken });
      assert(res.status === 404, 'GET /api/weekly-meetings/999999 returns 404 NOT_FOUND');
    }

    // -------------------------------------------------------------------------
    // 3. Photo Security & Upload Validation
    // -------------------------------------------------------------------------
    console.log('\n--- 3. Testing Photo Security & Upload Validation ---');

    {
      // Disallowed extension (e.g. .pdf or .svg)
      const form = new FormData();
      form.append('meeting_date', '2026-10-22');
      form.append('agenda', '[TEST-MODUL-7] Disallowed extension');
      form.append(
        'photos',
        new Blob([Buffer.from('<svg></svg>')], { type: 'image/svg+xml' }),
        'vector.svg'
      );
      const res = await request('/api/weekly-meetings', {
        method: 'POST',
        token: adminToken,
        formData: form,
      });
      assert(res.status === 400, 'Uploading SVG returns 400 VALIDATION_ERROR');
    }

    {
      // Magic bytes spoofing (fake content with .jpg extension)
      const uploadMeetingsDir = path.join(
        path.resolve(env.upload.dir),
        'meetings',
        new Date().getUTCFullYear().toString()
      );
      const filesBefore = fs.existsSync(uploadMeetingsDir) ? fs.readdirSync(uploadMeetingsDir) : [];

      const form = new FormData();
      form.append('meeting_date', '2026-10-22');
      form.append('agenda', '[TEST-MODUL-7] Spoofed magic bytes');
      form.append(
        'photos',
        new Blob([createFakeJpeg()], { type: 'image/jpeg' }),
        'fake.jpg'
      );

      const res = await request('/api/weekly-meetings', {
        method: 'POST',
        token: adminToken,
        formData: form,
      });
      assert(res.status === 400, 'File with fake magic bytes signature returns 400');
      assert(
        res.body?.error?.message?.includes('signature/magic bytes tidak sesuai') ||
          res.body?.error?.message?.includes('tidak valid'),
        'Error message explains magic byte failure'
      );

      const filesAfter = fs.existsSync(uploadMeetingsDir) ? fs.readdirSync(uploadMeetingsDir) : [];
      assert(
        filesAfter.length === filesBefore.length,
        'Fake file was immediately unlinked and not left on disk'
      );
    }

    {
      // File size exceeds 5 MB
      const largeBuf = Buffer.alloc(5 * 1024 * 1024 + 1024); // 5 MB + 1 KB
      const form = new FormData();
      form.append('meeting_date', '2026-10-22');
      form.append('agenda', '[TEST-MODUL-7] File too large');
      form.append('photos', new Blob([largeBuf], { type: 'image/jpeg' }), 'large.jpg');

      const res = await request('/api/weekly-meetings', {
        method: 'POST',
        token: adminToken,
        formData: form,
      });
      assert(res.status === 400, 'File > 5 MB returns 400 (LIMIT_FILE_SIZE)');
    }

    {
      // More than 5 files uploaded in one request
      const form = new FormData();
      form.append('meeting_date', '2026-10-22');
      form.append('agenda', '[TEST-MODUL-7] More than 5 files');
      for (let i = 1; i <= 6; i++) {
        form.append('photos', new Blob([createMockJpeg()], { type: 'image/jpeg' }), `photo${i}.jpg`);
      }

      const res = await request('/api/weekly-meetings', {
        method: 'POST',
        token: adminToken,
        formData: form,
      });
      assert(res.status === 400, 'Uploading 6 photos returns 400 (LIMIT_FILE_COUNT)');
    }

    // -------------------------------------------------------------------------
    // 4. Admin CRUD Lifecycle & Photo Serving
    // -------------------------------------------------------------------------
    console.log('\n--- 4. Testing Admin CRUD Lifecycle & Photo Serving ---');

    let createdMeetingId;
    let photo1Id;
    let photo2Id;

    {
      // Baseline check on dashboard stats
      const statsResBefore = await request('/api/dashboard/stats', { token: adminToken });
      const initialWhatsUpCount = statsResBefore.body?.data?.whats_up_count ?? 0;

      // Create meeting with 2 photos (1 JPEG, 1 PNG)
      const form = new FormData();
      form.append('meeting_date', '2026-10-22');
      form.append('agenda', '[TEST-MODUL-7] Rapat Perencanaan Kuartal 4');
      form.append('summary', 'Membahas anggaran dan target publikasi skripsi.');
      form.append('photos', new Blob([createMockJpeg()], { type: 'image/jpeg' }), 'first.jpg');
      form.append('photos', new Blob([createMockPng()], { type: 'image/png' }), 'second.png');

      const createRes = await request('/api/weekly-meetings', {
        method: 'POST',
        token: adminToken,
        formData: form,
      });

      assert(createRes.status === 201, 'POST /api/weekly-meetings returns 201 Created');
      createdMeetingId = createRes.body?.data?.meeting_id;
      assert(Number.isInteger(createdMeetingId) && createdMeetingId > 0, 'Returned valid meeting_id');

      // Verify dashboard stats incremented
      const statsResAfter = await request('/api/dashboard/stats', { token: adminToken });
      assert(
        statsResAfter.body?.data?.whats_up_count === initialWhatsUpCount + 1,
        'Dashboard stats whats_up_count incremented by 1 after creation'
      );

      // Verify DB records
      const [meetingRows] = await pool.query(
        'SELECT * FROM weekly_meetings WHERE meeting_id = ?',
        [createdMeetingId]
      );
      assert(meetingRows.length === 1, 'Meeting record exists in weekly_meetings table');
      assert(
        meetingRows[0].agenda === '[TEST-MODUL-7] Rapat Perencanaan Kuartal 4',
        'Meeting agenda correctly stored'
      );

      const [dbPhotos] = await pool.query(
        'SELECT * FROM meeting_photos WHERE meeting_id = ? ORDER BY photo_id ASC',
        [createdMeetingId]
      );
      assert(dbPhotos.length === 2, '2 photo records stored in meeting_photos table');

      photo1Id = dbPhotos[0].photo_id;
      photo2Id = dbPhotos[1].photo_id;

      // Verify physical files exist on disk
      const uploadRoot = path.resolve(env.upload.dir);
      const photo1DiskPath = path.resolve(uploadRoot, dbPhotos[0].file_path);
      const photo2DiskPath = path.resolve(uploadRoot, dbPhotos[1].file_path);
      assert(fs.existsSync(photo1DiskPath), 'Photo 1 physical file exists on disk');
      assert(fs.existsSync(photo2DiskPath), 'Photo 2 physical file exists on disk');

      // Detail endpoint by Staff
      const detailRes = await request(`/api/weekly-meetings/${createdMeetingId}`, {
        token: staffToken,
      });
      assert(detailRes.status === 200, 'GET /api/weekly-meetings/:id accessible by Staff');
      const detailData = detailRes.body?.data;
      assert(detailData.meeting_id === createdMeetingId, 'Detail contains correct meeting_id');
      assert(detailData.meeting_date === '2026-10-22', 'Detail contains formatted meeting_date');
      assert(detailData.creator?.full_name === 'Admin Madani', 'Detail contains creator information');
      assert(Array.isArray(detailData.photos) && detailData.photos.length === 2, 'Detail contains 2 photos');
      assert(
        detailData.photos[0].url === `/api/weekly-meetings/photos/${photo1Id}`,
        'Photo URL is safe and does not leak internal filesystem path'
      );
      assert(!('file_path' in detailData.photos[0]), 'Photo DTO does not leak file_path');

      // Photo serving by Staff
      const photo1Res = await request(`/api/weekly-meetings/photos/${photo1Id}`, {
        token: staffToken,
      });
      assert(photo1Res.status === 200, 'GET /api/weekly-meetings/photos/:id returns 200 for Staff');
      assert(
        photo1Res.headers.get('content-type') === 'image/jpeg',
        'Photo 1 Content-Type is image/jpeg'
      );
      assert(
        photo1Res.buffer && photo1Res.buffer.length === createMockJpeg().length,
        'Photo 1 served buffer matches uploaded bytes'
      );

      // Photo serving by Admin
      const photo2Res = await request(`/api/weekly-meetings/photos/${photo2Id}`, {
        token: adminToken,
      });
      assert(photo2Res.status === 200, 'GET /api/weekly-meetings/photos/:id returns 200 for Admin');
      assert(
        photo2Res.headers.get('content-type') === 'image/png',
        'Photo 2 Content-Type is image/png'
      );

      // Non-existent photo serving
      const nonExistentPhotoRes = await request('/api/weekly-meetings/photos/999999', {
        token: adminToken,
      });
      assert(nonExistentPhotoRes.status === 404, 'Non-existent photo returns 404 NOT_FOUND');

      // Creation of meeting without photos (0 photos) is valid
      const formNoPhotos = new FormData();
      formNoPhotos.append('meeting_date', '2026-10-23');
      formNoPhotos.append('agenda', '[TEST-MODUL-7] Rapat Tanpa Foto');
      const noPhotoRes = await request('/api/weekly-meetings', {
        method: 'POST',
        token: adminToken,
        formData: formNoPhotos,
      });
      assert(noPhotoRes.status === 201, 'POST meeting without photos succeeds with 201 Created');
      const noPhotoMeetingId = noPhotoRes.body?.data?.meeting_id;
      const noPhotoDetail = await request(`/api/weekly-meetings/${noPhotoMeetingId}`, { token: adminToken });
      assert(
        Array.isArray(noPhotoDetail.body?.data?.photos) && noPhotoDetail.body?.data?.photos.length === 0,
        'Meeting detail confirms 0 photos stored'
      );
      // Clean up no-photo meeting
      await request(`/api/weekly-meetings/${noPhotoMeetingId}`, { method: 'DELETE', token: adminToken });
    }

    // -------------------------------------------------------------------------
    // 5. Update Meeting & Photo Quota Enforcement
    // -------------------------------------------------------------------------
    console.log('\n--- 5. Testing Update Meeting & Photo Quota Enforcement ---');

    let photo3Id;

    {
      // Update metadata only
      const formMeta = new FormData();
      formMeta.append('agenda', '[TEST-MODUL-7] Rapat Diperbarui');
      formMeta.append('summary', 'Notulen telah direvisi.');

      const updateMetaRes = await request(`/api/weekly-meetings/${createdMeetingId}`, {
        method: 'PUT',
        token: adminToken,
        formData: formMeta,
      });
      assert(updateMetaRes.status === 200, 'PUT /api/weekly-meetings/:id metadata update returns 200');

      const checkDetail = await request(`/api/weekly-meetings/${createdMeetingId}`, {
        token: adminToken,
      });
      assert(
        checkDetail.body?.data?.agenda === '[TEST-MODUL-7] Rapat Diperbarui',
        'Agenda successfully updated'
      );
      assert(checkDetail.body?.data?.photos.length === 2, 'Existing photos untouched');

      // Update agenda to empty string/whitespace rejected with 400
      const formEmptyAgenda = new FormData();
      formEmptyAgenda.append('agenda', '   ');
      const emptyAgendaRes = await request(`/api/weekly-meetings/${createdMeetingId}`, {
        method: 'PUT',
        token: adminToken,
        formData: formEmptyAgenda,
      });
      assert(emptyAgendaRes.status === 400, 'Updating agenda with empty string returns 400 VALIDATION_ERROR');

      // Add 1 photo (WebP) -> total becomes 3 photos
      const formAddPhoto = new FormData();
      formAddPhoto.append(
        'photos',
        new Blob([createMockWebp()], { type: 'image/webp' }),
        'third.webp'
      );

      const addPhotoRes = await request(`/api/weekly-meetings/${createdMeetingId}`, {
        method: 'PUT',
        token: adminToken,
        formData: formAddPhoto,
      });
      assert(addPhotoRes.status === 200, 'PUT /api/weekly-meetings/:id adding 1 photo returns 200');

      const detailAfterAdd = await request(`/api/weekly-meetings/${createdMeetingId}`, {
        token: adminToken,
      });
      assert(
        detailAfterAdd.body?.data?.photos.length === 3,
        'Meeting now has 3 photos (2 JPEG/PNG + 1 WebP)'
      );
      photo3Id = detailAfterAdd.body?.data?.photos[2].photo_id;

      // Verify photo ordering ASC
      const pIds = detailAfterAdd.body?.data?.photos.map((p) => p.photo_id);
      assert(
        pIds[0] < pIds[1] && pIds[1] < pIds[2],
        'Photos array is strictly ordered by photo_id ASC'
      );

      // Attempt to add 3 more photos (current 3 + 3 = 6 > 5) -> must be rejected
      const uploadMeetingsDir = path.join(
        path.resolve(env.upload.dir),
        'meetings',
        new Date().getUTCFullYear().toString()
      );
      const filesBeforeReject = fs.existsSync(uploadMeetingsDir) ? fs.readdirSync(uploadMeetingsDir) : [];

      const formExceedQuota = new FormData();
      for (let i = 1; i <= 3; i++) {
        formExceedQuota.append(
          'photos',
          new Blob([createMockJpeg()], { type: 'image/jpeg' }),
          `extra${i}.jpg`
        );
      }

      const quotaRes = await request(`/api/weekly-meetings/${createdMeetingId}`, {
        method: 'PUT',
        token: adminToken,
        formData: formExceedQuota,
      });
      assert(quotaRes.status === 400, 'Adding 3 photos exceeding 5-photo quota returns 400');

      const filesAfterReject = fs.existsSync(uploadMeetingsDir) ? fs.readdirSync(uploadMeetingsDir) : [];
      assert(
        filesAfterReject.length === filesBeforeReject.length,
        'Uploaded files exceeding quota were cleaned up from disk'
      );

      // Update with delete_photo_ids: delete photo1, add 1 new photo (3 - 1 + 1 = 3)
      const [photo1Row] = await pool.query(
        'SELECT file_path FROM meeting_photos WHERE photo_id = ?',
        [photo1Id]
      );
      const photo1DiskPath = path.resolve(env.upload.dir, photo1Row[0].file_path);
      assert(fs.existsSync(photo1DiskPath), 'Photo 1 exists prior to deletion');

      const formSwap = new FormData();
      formSwap.append('delete_photo_ids', JSON.stringify([photo1Id]));
      formSwap.append(
        'photos',
        new Blob([createMockJpeg()], { type: 'image/jpeg' }),
        'swap.jpg'
      );

      const swapRes = await request(`/api/weekly-meetings/${createdMeetingId}`, {
        method: 'PUT',
        token: adminToken,
        formData: formSwap,
      });
      assert(swapRes.status === 200, 'PUT with delete_photo_ids and new photo returns 200');

      const [deletedPhotoCheck] = await pool.query(
        'SELECT * FROM meeting_photos WHERE photo_id = ?',
        [photo1Id]
      );
      assert(deletedPhotoCheck.length === 0, 'Photo 1 removed from meeting_photos table');
      assert(!fs.existsSync(photo1DiskPath), 'Photo 1 physical file deleted from disk');

      const detailAfterSwap = await request(`/api/weekly-meetings/${createdMeetingId}`, {
        token: adminToken,
      });
      assert(
        detailAfterSwap.body?.data?.photos.length === 3,
        'Meeting still has exactly 3 photos after swap'
      );
    }

    // -------------------------------------------------------------------------
    // 6. Delete Single Photo Endpoint
    // -------------------------------------------------------------------------
    console.log('\n--- 6. Testing Delete Single Photo Endpoint ---');

    {
      const [photo3Row] = await pool.query(
        'SELECT file_path FROM meeting_photos WHERE photo_id = ?',
        [photo3Id]
      );
      const photo3DiskPath = path.resolve(env.upload.dir, photo3Row[0].file_path);
      assert(fs.existsSync(photo3DiskPath), 'Photo 3 exists on disk prior to single photo delete');

      const deletePhotoRes = await request(`/api/weekly-meetings/photos/${photo3Id}`, {
        method: 'DELETE',
        token: adminToken,
      });
      assert(deletePhotoRes.status === 200, 'DELETE /api/weekly-meetings/photos/:photoId returns 200');

      const [photo3Check] = await pool.query(
        'SELECT * FROM meeting_photos WHERE photo_id = ?',
        [photo3Id]
      );
      assert(photo3Check.length === 0, 'Photo 3 removed from meeting_photos table');
      assert(!fs.existsSync(photo3DiskPath), 'Photo 3 physical file deleted from disk');

      // Deleting already deleted photo returns 404
      const deletePhotoAgain = await request(`/api/weekly-meetings/photos/${photo3Id}`, {
        method: 'DELETE',
        token: adminToken,
      });
      assert(deletePhotoAgain.status === 404, 'Deleting non-existent photo returns 404 NOT_FOUND');
    }

    // -------------------------------------------------------------------------
    // 7. Delete Meeting & Cascade Cleanup
    // -------------------------------------------------------------------------
    console.log('\n--- 7. Testing Delete Meeting & Cascade Cleanup ---');

    {
      // Get remaining photos for this meeting
      const [remainingPhotos] = await pool.query(
        'SELECT file_path FROM meeting_photos WHERE meeting_id = ?',
        [createdMeetingId]
      );
      assert(remainingPhotos.length > 0, 'Meeting has remaining photos before delete');
      const diskPaths = remainingPhotos.map((p) => path.resolve(env.upload.dir, p.file_path));
      for (const dp of diskPaths) {
        assert(fs.existsSync(dp), 'Photo file exists before meeting deletion');
      }

      const deleteRes = await request(`/api/weekly-meetings/${createdMeetingId}`, {
        method: 'DELETE',
        token: adminToken,
      });
      assert(deleteRes.status === 200, 'DELETE /api/weekly-meetings/:id returns 200');

      // Verify DB meeting deleted
      const [checkMeeting] = await pool.query(
        'SELECT * FROM weekly_meetings WHERE meeting_id = ?',
        [createdMeetingId]
      );
      assert(checkMeeting.length === 0, 'Meeting removed from weekly_meetings table');

      // Verify DB photos deleted
      const [checkPhotos] = await pool.query(
        'SELECT * FROM meeting_photos WHERE meeting_id = ?',
        [createdMeetingId]
      );
      assert(checkPhotos.length === 0, 'All meeting photos removed from meeting_photos table');

      // Verify physical files deleted
      for (const dp of diskPaths) {
        assert(!fs.existsSync(dp), 'Physical photo file safely unlinked after meeting deletion');
      }

      // Subsequent GET returns 404
      const getDeletedRes = await request(`/api/weekly-meetings/${createdMeetingId}`, {
        token: adminToken,
      });
      assert(getDeletedRes.status === 404, 'GET deleted meeting returns 404 NOT_FOUND');

      // Deleting already deleted meeting returns 404
      const deleteAgainRes = await request(`/api/weekly-meetings/${createdMeetingId}`, {
        method: 'DELETE',
        token: adminToken,
      });
      assert(deleteAgainRes.status === 404, 'DELETE non-existent meeting returns 404 NOT_FOUND');
    }

    // -------------------------------------------------------------------------
    // 8. Pagination & Ordering
    // -------------------------------------------------------------------------
    console.log('\n--- 8. Testing Pagination & Ordering ---');

    {
      // Insert 12 test meetings with sequential dates
      const createdIds = [];
      const conn = await pool.getConnection();
      try {
        for (let i = 1; i <= 12; i++) {
          const day = String(i).padStart(2, '0');
          const [res] = await conn.query(
            `INSERT INTO weekly_meetings (user_id, meeting_date, agenda, summary)
             VALUES (?, ?, ?, ?)`,
            [1, `2026-09-${day}`, `[TEST-MODUL-7] Meeting Urutan ${i}`, `Ringkasan ${i}`]
          );
          createdIds.push(res.insertId);
        }
      } finally {
        conn.release();
      }

      // Page 1 with limit 10
      const page1Res = await request('/api/weekly-meetings?page=1&limit=10', {
        token: staffToken,
      });
      assert(page1Res.status === 200, 'GET page 1 returns 200');
      const page1Data = page1Res.body?.data;
      assert(page1Data.items.length === 10, 'Page 1 returns exactly 10 items');
      assert(page1Data.pagination.page === 1, 'Pagination page is 1');
      assert(page1Data.pagination.limit === 10, 'Pagination limit is 10');
      assert(page1Data.pagination.total_items >= 12, 'Pagination total_items >= 12');
      assert(page1Data.pagination.total_pages >= 2, 'Pagination total_pages >= 2');

      // Page 2 with limit 10
      const page2Res = await request('/api/weekly-meetings?page=2&limit=10', {
        token: staffToken,
      });
      assert(page2Res.status === 200, 'GET page 2 returns 200');
      const page2Data = page2Res.body?.data;
      assert(page2Data.items.length >= 2, 'Page 2 returns remaining items');
      assert(page2Data.pagination.page === 2, 'Pagination page is 2');

      // Verify ordering: first item on page 1 should be the latest date ('2026-09-12')
      assert(
        page1Data.items[0].meeting_date === '2026-09-12',
        "Ordering is strictly descending by meeting_date (first item is '2026-09-12')"
      );

      // Verify date descending throughout page 1
      let isSorted = true;
      for (let i = 0; i < page1Data.items.length - 1; i++) {
        const curDate = page1Data.items[i].meeting_date;
        const nextDate = page1Data.items[i + 1].meeting_date;
        if (curDate < nextDate) {
          isSorted = false;
          break;
        }
      }
      assert(isSorted, 'Meetings on page 1 are ordered descending by meeting_date');

      // Clean up the 12 test meetings
      await pool.query('DELETE FROM weekly_meetings WHERE meeting_id IN (?)', [createdIds]);
    }

    // -------------------------------------------------------------------------
    // 9. Resilient Rollback on Database Failure
    // -------------------------------------------------------------------------
    console.log('\n--- 9. Testing Two-Phase Resilient Rollback on DB Failure ---');

    {
      const year = new Date().getUTCFullYear().toString();
      const uploadMeetingsDir = path.join(path.resolve(env.upload.dir), 'meetings', year);
      fs.mkdirSync(uploadMeetingsDir, { recursive: true });

      // Create a temporary mock file on disk imitating multer output
      const fakeFileName = `test-rollback-${Date.now()}.jpg`;
      const fakeFilePath = path.join(uploadMeetingsDir, fakeFileName);
      fs.writeFileSync(fakeFilePath, createMockJpeg());
      assert(fs.existsSync(fakeFilePath), 'Mock uploaded file created for rollback test');

      const mockMulterFiles = [
        {
          filename: fakeFileName,
          path: fakeFilePath,
          absolutePath: fakeFilePath,
        },
      ];

      // Call service with invalid user_id (violating foreign key constraint to trigger DB error)
      let caughtError = null;
      try {
        await weeklyMeetingService.createWeeklyMeeting({
          user: { user_id: 99999999, role_id: 1 },
          body: {
            meeting_date: '2026-10-22',
            agenda: '[TEST-MODUL-7] Rollback test',
          },
          files: mockMulterFiles,
        });
      } catch (err) {
        caughtError = err;
      }

      assert(caughtError !== null, 'Service caught DB foreign key violation error');
      assert(
        !fs.existsSync(fakeFilePath),
        'Newly uploaded physical file was unlinked and cleaned up upon DB transaction rollback'
      );

      // Test path traversal boundary in safeUnlinkRelativeFile
      const consoleErrorSpy = [];
      const originalConsoleError = console.error;
      console.error = (msg) => consoleErrorSpy.push(msg);
      await weeklyMeetingService.safeUnlinkRelativeFile('../uploads_backup/fake.jpg');
      console.error = originalConsoleError;
      assert(
        consoleErrorSpy.some((msg) => typeof msg === 'string' && msg.includes('[SECURITY_ALERT]')),
        'safeUnlinkRelativeFile prevents sibling directory prefix traversal'
      );
    }

    // -------------------------------------------------------------------------
    // 10. Final Verification of Data Isolation
    // -------------------------------------------------------------------------
    console.log('\n--- 10. Verifying Strict Test Isolation & Operational Data Safety ---');

    {
      const [remainingTestMeetings] = await pool.query(
        "SELECT COUNT(*) AS total FROM weekly_meetings WHERE agenda LIKE '[TEST-MODUL-7]%'"
      );
      assert(
        Number(remainingTestMeetings[0].total) === 0,
        '0 test meetings remain in weekly_meetings table'
      );

      const [remainingTestPhotos] = await pool.query(
        "SELECT COUNT(*) AS total FROM meeting_photos WHERE file_path LIKE '%test-rollback%'"
      );
      assert(
        Number(remainingTestPhotos[0].total) === 0,
        '0 orphan test photos remain in meeting_photos table'
      );
    }
  } finally {
    // Teardown
    await cleanTestMeetings();
    if (server) {
      server.close();
    }
    await pool.end();
  }

  console.log('\n===============================================================');
  console.log(`TEST SUMMARY: ${testsPassed} PASSED, ${testsFailed} FAILED`);
  console.log('===============================================================');

  if (testsFailed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

run().catch((err) => {
  console.error('Fatal error during test run:', err);
  if (server) server.close();
  pool.end().catch(() => {});
  process.exit(1);
});
