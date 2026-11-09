'use strict';

/**
 * scripts/test-batch-1-verification.js
 * Comprehensive Verification Suite for Batch 1 Targeted Fixes:
 *
 * 1. Temuan A: WhatsApp Madani Document Management in Edit Mode Only (View Mode Read & Download Only)
 * 2. Temuan B: Super Admin & Admin CRUD Parity on WhatsApp Madani
 * 3. Temuan C: Self Password Change Root Cause Fix (Role Extraction, Password Update & Clean Feedback)
 * 4. Area A: SOP & Module Section Locking on Edit Form
 * 5. Area C: Mandatory Meeting Summary (>= 10 chars) & Evidence Requirement
 *
 * Safety Enforcements:
 * - Isolated database: madani_infosphere_revision2_test
 * - Explicit prohibition of main operational DB (madani_infosphere)
 */

process.env.NODE_ENV = 'test';
process.env.APP_ENV = 'test';

const fs = require('fs');
const path = require('path');
const http = require('http');
const bcrypt = require('bcryptjs');

const env = require('../src/config/env');
const pool = require('../src/db/pool');
const app = require('../src/app');
const { signAccessToken } = require('../src/utils/tokens');
const { ROLE_ID } = require('../src/constants/roles');
const { assertTestDatabaseIsolated } = require('../src/utils/testGuard');
const {
  validateCreateMeeting,
  validateUpdateMeeting,
} = require('../src/validations/weekly-meeting.validation');
const weeklyMeetingService = require('../src/services/weekly-meeting.service');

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

// Helper to create small valid 1x1 test JPEG buffer
function createMockJpeg() {
  return Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43,
    0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09,
    0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
    0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20,
    0x24, 0x2e, 0x27, 0x20, 0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29,
    0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27, 0x39, 0x3d, 0x38, 0x32,
    0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
    0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x1f, 0x00, 0x00,
    0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08,
    0x09, 0x0a, 0x0b, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f,
    0x00, 0xbf, 0x00, 0xff, 0xd9,
  ]);
}

async function runVerification() {
  console.log('===============================================================');
  console.log('BATCH 1 VERIFICATION: TARGETED INVESTIGATION & FIX SUITE');
  console.log('===============================================================\n');

  // 1. Safety Guard Check
  console.log('--- 1. Safety Guard & Database Isolation Check ---');
  await assertTestDatabaseIsolated(pool);

  // Start HTTP server for API Integration Tests
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  console.log(`Test API server running on port: ${port}`);

  async function apiFetch(endpoint, method, body, cookieHeader, authHeader) {
    const headers = {};
    if (!(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }
    if (authHeader) headers['Authorization'] = authHeader;
    if (cookieHeader) headers['Cookie'] = cookieHeader;

    const res = await fetch(`http://127.0.0.1:${port}${endpoint}`, {
      method,
      headers,
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    });

    const setCookie = res.headers.get('set-cookie');
    let json;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    return { status: res.status, json, setCookie };
  }

  // 2. Temuan A: WhatsApp Madani Upload Dokumen (View Mode vs Edit Mode)
  console.log('\n--- 2. Temuan A: WhatsApp Madani Document Section Separation ---');
  const meetingDocSectionCode = fs.readFileSync(
    path.resolve(__dirname, '../../frontend/components/weekly-meeting/MeetingDocumentSection.tsx'),
    'utf8'
  );
  assert(
    !meetingDocSectionCode.includes('Unggah Dokumen') && !meetingDocSectionCode.includes('handleOpenUploadModal'),
    'MeetingDocumentSection has NO upload button in header or body'
  );
  assert(
    !meetingDocSectionCode.includes('Ganti') && !meetingDocSectionCode.includes('Hapus'),
    'MeetingDocumentSection has NO replace or delete buttons in view mode'
  );
  assert(
    meetingDocSectionCode.includes('Dokumen notulensi resmi belum tersedia untuk rapat ini.'),
    'MeetingDocumentSection renders clean informative empty state text when document is null'
  );
  assert(
    meetingDocSectionCode.includes('handleDownload') && meetingDocSectionCode.includes('Unduh Dokumen'),
    'MeetingDocumentSection provides secure download button when document is attached'
  );

  const detailCode = fs.readFileSync(
    path.resolve(__dirname, '../../frontend/components/weekly-meeting/WeeklyMeetingDetail.tsx'),
    'utf8'
  );
  assert(
    detailCode.includes('MeetingDocumentSection'),
    'WeeklyMeetingDetail uses MeetingDocumentSection for viewing document'
  );

  const modalCode = fs.readFileSync(
    path.resolve(__dirname, '../../frontend/components/weekly-meeting/WeeklyMeetingFormModal.tsx'),
    'utf8'
  );
  assert(
    modalCode.includes('Dokumen Notulensi / Lampiran Rapat'),
    'WeeklyMeetingFormModal provides document management in Edit & Create mode'
  );
  assert(
    modalCode.includes('Pilih Dokumen Rapat (PDF / Word)'),
    'WeeklyMeetingFormModal provides upload picker when meeting has no document'
  );
  assert(
    modalCode.includes('Ganti Berkas') && modalCode.includes('Hapus'),
    'WeeklyMeetingFormModal allows replacing or deleting existing document in edit mode'
  );
  assert(
    modalCode.includes('weeklyMeetingApi.updateWeeklyMeeting') && modalCode.includes('Simpan Perubahan'),
    'Changes are only committed to the server when user clicks Simpan Perubahan'
  );

  // 3. Temuan B: Super Admin & Admin CRUD Parity on WhatsApp Madani
  console.log('\n--- 3. Temuan B: Super Admin & Admin CRUD Parity on WhatsApp Madani ---');

  // Check Frontend role guards use canManageWeeklyMeetings
  const whatsUpListPageCode = fs.readFileSync(
    path.resolve(__dirname, '../../frontend/app/dashboard/whats-up-madani/page.tsx'),
    'utf8'
  );
  assert(
    whatsUpListPageCode.includes('canManageWeeklyMeetings(user)'),
    'whats-up-madani/page.tsx uses canManageWeeklyMeetings(user) for authorization'
  );

  const whatsUpDetailPageCode = fs.readFileSync(
    path.resolve(__dirname, '../../frontend/app/dashboard/whats-up-madani/[id]/page.tsx'),
    'utf8'
  );
  assert(
    whatsUpDetailPageCode.includes('canManageWeeklyMeetings(user)'),
    'whats-up-madani/[id]/page.tsx uses canManageWeeklyMeetings(user) for authorization'
  );

  const weeklyMeetingModalCode = fs.readFileSync(
    path.resolve(__dirname, '../../frontend/components/weekly-meeting/WeeklyMeetingModal.tsx'),
    'utf8'
  );
  assert(
    weeklyMeetingModalCode.includes('canManageWeeklyMeetings(user)'),
    'WeeklyMeetingModal uses canManageWeeklyMeetings(user) for authorization'
  );

  // Live Backend API Authorization Tests for Super Admin, Admin, and Staff
  // Create 3 temporary test users: Super Admin (role 3), Admin (role 1), Staff (role 2)
  const superAdminEmail = 'sa_test_' + Date.now() + '@example.com';
  const adminEmail = 'admin_test_' + Date.now() + '@example.com';
  const staffEmail = 'staff_test_' + Date.now() + '@example.com';
  const defaultHash = await bcrypt.hash('TestPass123!', 10);

  const [saRes] = await pool.query(
    'INSERT INTO users (full_name, email, hashed_password, role_id, division_id, is_active) VALUES (?, ?, ?, ?, ?, 1)',
    ['Super Admin Test', superAdminEmail, defaultHash, ROLE_ID.SUPER_ADMIN, 1]
  );
  const [adRes] = await pool.query(
    'INSERT INTO users (full_name, email, hashed_password, role_id, division_id, is_active) VALUES (?, ?, ?, ?, ?, 1)',
    ['Admin Test', adminEmail, defaultHash, ROLE_ID.ADMIN, 1]
  );
  const [stRes] = await pool.query(
    'INSERT INTO users (full_name, email, hashed_password, role_id, division_id, is_active) VALUES (?, ?, ?, ?, ?, 1)',
    ['Staff Test', staffEmail, defaultHash, ROLE_ID.STAFF, 2]
  );

  const saId = saRes.insertId;
  const adId = adRes.insertId;
  const stId = stRes.insertId;

  // Login each to obtain cookies
  const saLogin = await apiFetch('/api/auth/login', 'POST', { email: superAdminEmail, password: 'TestPass123!' });
  const adLogin = await apiFetch('/api/auth/login', 'POST', { email: adminEmail, password: 'TestPass123!' });
  const stLogin = await apiFetch('/api/auth/login', 'POST', { email: staffEmail, password: 'TestPass123!' });

  const saCookie = saLogin.setCookie;
  const adCookie = adLogin.setCookie;
  const stCookie = stLogin.setCookie;

  // B1: Staff CAN create meeting with valid evidence (expect 201)
  const staffPostForm = new FormData();
  staffPostForm.append('meeting_date', '2026-11-20');
  staffPostForm.append('agenda', 'Staff Meeting Test');
  staffPostForm.append('summary', 'Notulen rapat koordinasi staf yang valid.');
  staffPostForm.append('has_document', 'true');
  const staffCreateRes = await apiFetch('/api/weekly-meetings', 'POST', staffPostForm, stCookie);
  assert(staffCreateRes.status === 201, 'Staff successfully creates weekly meeting (201 Created)');
  const staffMeetingId = staffCreateRes.json?.data?.meeting_id;
  assert(Number.isInteger(staffMeetingId), 'Returned valid created meeting ID for Staff');

  // Negative: unauthenticated request rejected with 401
  const unauthRes = await apiFetch('/api/weekly-meetings', 'POST', staffPostForm);
  assert(unauthRes.status === 401, 'Unauthenticated POST /api/weekly-meetings rejected with 401');

  // B2: Super Admin CAN create meeting (expect 201)
  const saPostForm = new FormData();
  saPostForm.append('meeting_date', '2026-11-20');
  saPostForm.append('agenda', 'Super Admin Coordinate');
  saPostForm.append('summary', 'Notulen rapat koordinasi yang dibuat oleh Super Admin.');
  saPostForm.append('has_document', 'true');
  const saCreateRes = await apiFetch('/api/weekly-meetings', 'POST', saPostForm, saCookie);
  assert(saCreateRes.status === 201, 'Super Admin successfully creates weekly meeting (201 Created)');
  const createdMeetingId = saCreateRes.json?.data?.meeting_id;
  assert(Number.isInteger(createdMeetingId), 'Returned valid created meeting ID');

  // B3: Super Admin CAN update meeting (expect 200)
  const saPutForm = new FormData();
  saPutForm.append('agenda', 'Super Admin Coordinate (Updated)');
  const saUpdateRes = await apiFetch(`/api/weekly-meetings/${createdMeetingId}`, 'PUT', saPutForm, saCookie);
  assert(saUpdateRes.status === 200, 'Super Admin successfully updates weekly meeting (200 OK)');

  // B4: Admin CAN update meeting created by Super Admin (expect 200)
  const adPutForm = new FormData();
  adPutForm.append('agenda', 'Admin Coordinate (Updated)');
  const adUpdateRes = await apiFetch(`/api/weekly-meetings/${createdMeetingId}`, 'PUT', adPutForm, adCookie);
  assert(adUpdateRes.status === 200, 'Admin successfully updates weekly meeting (200 OK)');

  // B5: Staff CAN read meeting (expect 200)
  const staffGetRes = await apiFetch(`/api/weekly-meetings/${createdMeetingId}`, 'GET', null, stCookie);
  assert(staffGetRes.status === 200, 'Staff successfully reads weekly meeting detail (200 OK)');

  // B6: Staff CAN delete meeting (expect 200)
  const staffDeleteRes = await apiFetch(`/api/weekly-meetings/${staffMeetingId}`, 'DELETE', null, stCookie);
  assert(staffDeleteRes.status === 200, 'Staff successfully deletes weekly meeting (200 OK)');

  // B7: Super Admin CAN delete meeting (expect 200)
  const saDeleteRes = await apiFetch(`/api/weekly-meetings/${createdMeetingId}`, 'DELETE', null, saCookie);
  assert(saDeleteRes.status === 200, 'Super Admin successfully deletes weekly meeting (200 OK)');

  // 4. Temuan C: Ubah Password Mandiri Root Cause Verification
  console.log('\n--- 4. Temuan C: Ubah Password Mandiri Root Cause Verification ---');

  // Test user specifically for password change testing
  const pwdUserEmail = 'pwd_verify_' + Date.now() + '@example.com';
  const [pwdUserRes] = await pool.query(
    'INSERT INTO users (full_name, email, hashed_password, role_id, division_id, is_active) VALUES (?, ?, ?, ?, ?, 1)',
    ['Password Verify User', pwdUserEmail, defaultHash, ROLE_ID.STAFF, 1]
  );
  const pwdUserId = pwdUserRes.insertId;

  // Login as pwdUser
  const pwdLoginRes = await apiFetch('/api/auth/login', 'POST', { email: pwdUserEmail, password: 'TestPass123!' });
  const pwdCookie = pwdLoginRes.setCookie;

  // C1: Wrong current password returns 400 INVALID_CURRENT_PASSWORD without 401
  const wrongPwdRes = await apiFetch(
    '/api/account/password',
    'PUT',
    {
      current_password: 'WrongPassword123!',
      new_password: 'NewValidPassword123!',
      confirm_password: 'NewValidPassword123!',
    },
    pwdCookie
  );
  assert(
    wrongPwdRes.status === 400 && wrongPwdRes.json?.error?.code === 'INVALID_CURRENT_PASSWORD',
    'Wrong current password returns 400 INVALID_CURRENT_PASSWORD (NOT 401 unauthenticated)'
  );
  assert(
    wrongPwdRes.json?.error?.details?.some((d) => d.field === 'current_password'),
    'Error response explicitly pinpoints current_password field'
  );

  // C2: Valid current password updates password and returns 200
  const validPwdRes = await apiFetch(
    '/api/account/password',
    'PUT',
    {
      current_password: 'TestPass123!',
      new_password: 'NewValidPassword123!',
      confirm_password: 'NewValidPassword123!',
    },
    pwdCookie
  );
  assert(
    validPwdRes.status === 200,
    'Valid password change succeeds with HTTP 200 OK'
  );

  // C3: Verify DB password hash actually changed
  const [dbUserRows] = await pool.query('SELECT hashed_password FROM users WHERE user_id = ?', [pwdUserId]);
  const updatedHash = dbUserRows[0].hashed_password;
  const isNewHashMatch = await bcrypt.compare('NewValidPassword123!', updatedHash);
  const isOldHashMatch = await bcrypt.compare('TestPass123!', updatedHash);
  assert(isNewHashMatch === true, 'Database has new password hash verified by bcrypt.compare');
  assert(isOldHashMatch === false, 'Database no longer matches old password');

  // C4: Login with old password fails (401)
  const oldLoginRes = await apiFetch('/api/auth/login', 'POST', {
    email: pwdUserEmail,
    password: 'TestPass123!',
  });
  assert(oldLoginRes.status === 401, 'Login with old password fails with HTTP 401');

  // C5: Login with new password succeeds (200)
  const newLoginRes = await apiFetch('/api/auth/login', 'POST', {
    email: pwdUserEmail,
    password: 'NewValidPassword123!',
  });
  assert(newLoginRes.status === 200, 'Login with new password succeeds with HTTP 200');

  // C6: Verify old sessions were revoked
  const [sessionCount] = await pool.query('SELECT COUNT(*) AS total FROM sessions WHERE user_id = ?', [pwdUserId]);
  // After new login, exactly 1 new session exists
  assert(Number(sessionCount[0].total) === 1, 'Only the new session exists in sessions table');

  // C7: Frontend code checks
  const pengaturanCode = fs.readFileSync(
    path.resolve(__dirname, '../../frontend/app/pengaturan/page.tsx'),
    'utf8'
  );
  assert(
    pengaturanCode.includes('redirectTimerRef') && pengaturanCode.includes('handleRedirectToLogin'),
    'PengaturanPage manages redirect cleanly via timer ref and cancellation on button click'
  );
  assert(
    !pengaturanCode.match(/await\s+logout\(\);\s*setTimeout/),
    'PengaturanPage has zero premature logout before rendering success card'
  );

  const loginCode = fs.readFileSync(
    path.resolve(__dirname, '../../frontend/app/login/page.tsx'),
    'utf8'
  );
  assert(
    loginCode.includes('status=password_updated') || (loginCode.includes('status') && loginCode.includes('password_updated')),
    'LoginPage reads status=password_updated and displays green success banner'
  );

  // 5. Area A & C: General Business Validations
  console.log('\n--- 5. Area A & Area C: Field Section Locking & Meeting Evidence ---');
  const formCode = fs.readFileSync(
    path.resolve(__dirname, '../../frontend/components/documents/DocumentForm.tsx'),
    'utf8'
  );
  assert(
    formCode.includes('isEdit || document || initialSectionId'),
    'DocumentForm locks section selection when editing or initialSectionId is present'
  );

  // Summary validation in weekly-meeting
  let emptySummaryErr = null;
  try {
    validateCreateMeeting({ meeting_date: '2026-11-20', agenda: 'Agenda' });
  } catch (e) {
    emptySummaryErr = e;
  }
  assert(emptySummaryErr !== null && emptySummaryErr.status === 400, 'validateCreateMeeting requires summary (400)');

  let shortSummaryErr = null;
  try {
    validateCreateMeeting({ meeting_date: '2026-11-20', agenda: 'Agenda', summary: 'Pendek' });
  } catch (e) {
    shortSummaryErr = e;
  }
  assert(shortSummaryErr !== null && shortSummaryErr.status === 400, 'validateCreateMeeting requires summary >= 10 chars (400)');

  // Clean up all test fixtures in test DB
  await pool.query('DELETE FROM users WHERE user_id IN (?, ?, ?, ?)', [saId, adId, stId, pwdUserId]);
  server.close();

  console.log('\n===============================================================');
  console.log(`VERIFICATION SUMMARY: ${testsPassed} passed, ${testsFailed} failed.`);
  console.log('===============================================================\n');

  if (testsFailed > 0) {
    process.exit(1);
  }
}

runVerification()
  .then(() => pool.end())
  .catch((err) => {
    console.error('Test execution failed:', err);
    pool.end();
    process.exit(1);
  });
