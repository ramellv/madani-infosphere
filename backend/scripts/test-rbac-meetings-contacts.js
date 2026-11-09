'use strict';

/**
 * test-rbac-meetings-contacts.js
 * Comprehensive Verification Test Suite for RBAC Updates:
 * - Whats Up Madani (Full CRUD for Staff, Admin, Super Admin)
 * - Direktori Contact Person (Full CRUD for Staff, Admin, Super Admin)
 * - Division independence for Staff
 * - Unauthenticated rejection & invalid role rejection
 * - Regression check on other modules
 */

process.env.NODE_ENV = 'test';
process.env.APP_ENV = 'test';

const path = require('path');
const fs = require('fs');
const http = require('http');
const bcrypt = require('bcryptjs');

const pool = require('../src/db/pool');
const app = require('../src/app');
const { assertTestDatabaseIsolated } = require('../src/utils/testGuard');

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Assertion Failed: ${message}`);
  }
  console.log(`  [PASS] ${message}`);
}

async function runTestSuite() {
  console.log('===============================================================');
  console.log('RBAC UPDATE VERIFICATION: WHATS UP MADANI & CONTACT PERSONS');
  console.log('===============================================================');

  // 1. Safety Guard Checks
  console.log('\n--- 1. Safety Guard & Database Isolation Check ---');
  await assertTestDatabaseIsolated(pool);

  let server;
  const createdUserIds = [];

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  console.log(`Test API server running on port: ${port}`);

  try {
    async function apiFetch(endpoint, method = 'GET', body = null, cookieHeader = null) {
    const headers = {};
    let payload = null;

    if (body instanceof FormData) {
      payload = body;
    } else if (body) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }

    if (cookieHeader) {
      headers['Cookie'] = cookieHeader;
    }

    const res = await fetch(`http://127.0.0.1:${port}${endpoint}`, {
      method,
      headers,
      body: payload,
    });

    const setCookie = res.headers.get('set-cookie');
    let json = null;
    try {
      json = await res.json();
    } catch (_) {
      json = null;
    }

    return { status: res.status, json, setCookie };
  }

  // 2. Setup Test Users
  console.log('\n--- 2. Setting Up Test Users ---');
  const timestamp = Date.now();
  const testPassword = 'Password123!';
  const hashedPassword = await bcrypt.hash(testPassword, 10);

  async function createTestUser({ email, fullName, roleId, divisionId }) {
    const [res] = await pool.query(
      'INSERT INTO users (full_name, email, hashed_password, role_id, division_id, is_active) VALUES (?, ?, ?, ?, ?, 1)',
      [fullName, email, hashedPassword, roleId, divisionId]
    );
    const userId = res.insertId;

    const loginRes = await apiFetch('/api/auth/login', 'POST', { email, password: testPassword });
    if (loginRes.status !== 200 || !loginRes.setCookie) {
      throw new Error(`Failed to login test user ${email}: status ${loginRes.status}`);
    }

    return {
      userId,
      email,
      fullName,
      roleId,
      divisionId,
      cookie: loginRes.setCookie,
    };
  }

  // Staff Div 1 (Tim Hutan dan Iklim)
  const staff1 = await createTestUser({
    email: `staff1_rbac_${timestamp}@test.org`,
    fullName: 'Staff Divisi 1 (Hutan & Iklim)',
    roleId: 2,
    divisionId: 1,
  });

  // Staff Div 2 (Tim Komoditas Berkelanjutan)
  const staff2 = await createTestUser({
    email: `staff2_rbac_${timestamp}@test.org`,
    fullName: 'Staff Divisi 2 (Komoditas)',
    roleId: 2,
    divisionId: 2,
  });

  // Admin (Role 1, Keuangan)
  const admin = await createTestUser({
    email: `admin_rbac_${timestamp}@test.org`,
    fullName: 'Admin Operational',
    roleId: 1,
    divisionId: 5,
  });

  // Super Admin (Role 3, Direksi)
  const superAdmin = await createTestUser({
    email: `sa_rbac_${timestamp}@test.org`,
    fullName: 'Super Administrator',
    roleId: 3,
    divisionId: 10,
  });

  console.log('  [PASS] Test users created and authenticated successfully:');
  console.log(`    - Staff Div 1 (User ID: ${staff1.userId}, Division: 1, Role: 2)`);
  console.log(`    - Staff Div 2 (User ID: ${staff2.userId}, Division: 2, Role: 2)`);
  console.log(`    - Admin (User ID: ${admin.userId}, Division: 5, Role: 1)`);
  console.log(`    - Super Admin (User ID: ${superAdmin.userId}, Division: 10, Role: 3)`);
  createdUserIds.push(staff1.userId, staff2.userId, admin.userId, superAdmin.userId);

  // 3. Unauthenticated & Invalid Role Rejection
  console.log('\n--- 3. Unauthenticated & Invalid Role Rejection ---');
  {
    // A. Unauthenticated Whats Up Madani
    const resMeetingList = await apiFetch('/api/weekly-meetings');
    assert(resMeetingList.status === 401, 'Unauthenticated GET /api/weekly-meetings rejected with 401');

    const formUnauthMeeting = new FormData();
    formUnauthMeeting.append('meeting_date', '2026-11-04');
    formUnauthMeeting.append('summary', 'Ringkasan yang tidak terotentikasi.');
    formUnauthMeeting.append('has_document', 'true');
    const resMeetingCreate = await apiFetch('/api/weekly-meetings', 'POST', formUnauthMeeting);
    assert(resMeetingCreate.status === 401, 'Unauthenticated POST /api/weekly-meetings rejected with 401');

    // B. Unauthenticated Contact Persons
    const resContactList = await apiFetch('/api/contact-persons');
    assert(resContactList.status === 401, 'Unauthenticated GET /api/contact-persons rejected with 401');

    const resContactCreate = await apiFetch('/api/contact-persons', 'POST', {
      name: 'Unauth Contact',
      email: 'unauth@test.org',
    });
    assert(resContactCreate.status === 401, 'Unauthenticated POST /api/contact-persons rejected with 401');

    // C. Non-existent role or invalid token
    const fakeTokenCookie = 'session_token=invalid.jwt.token; Path=/; HttpOnly';
    const resFakeMeeting = await apiFetch('/api/weekly-meetings', 'GET', null, fakeTokenCookie);
    assert(resFakeMeeting.status === 401, 'Invalid session token rejected with 401');
  }

  // 4. Whats Up Madani Full CRUD Tests (Staff Div 1, Staff Div 2, Admin, Super Admin)
  console.log('\n--- 4. Whats Up Madani Full CRUD Tests ---');
  let meetingIdStaff1;
  {
    // A. Staff Div 1: Create Meeting
    const formCreateStaff1 = new FormData();
    formCreateStaff1.append('meeting_date', '2026-11-04');
    formCreateStaff1.append('agenda', 'Koordinasi Mingguan Hutan & Iklim');
    formCreateStaff1.append('summary', 'Notulensi rapat koordinasi mingguan oleh staf divisi 1 tentang progres program.');
    formCreateStaff1.append('has_document', 'true');

    const resCreateStaff1 = await apiFetch('/api/weekly-meetings', 'POST', formCreateStaff1, staff1.cookie);
    assert(resCreateStaff1.status === 201, 'Staff (Div 1) successfully CREATES weekly meeting (201 Created)');
    meetingIdStaff1 = resCreateStaff1.json?.data?.meeting_id;
    assert(Number.isInteger(meetingIdStaff1), 'Valid meeting_id returned from create');

    // Verify Audit Trail in DB
    const [meetingRow] = await pool.query('SELECT user_id FROM weekly_meetings WHERE meeting_id = ?', [meetingIdStaff1]);
    assert(meetingRow[0]?.user_id === staff1.userId, `Audit trail verified: weekly_meetings.user_id = ${staff1.userId} (Staff 1)`);

    // B. Staff Div 1: Read Meeting List & Detail
    const resListStaff1 = await apiFetch('/api/weekly-meetings', 'GET', null, staff1.cookie);
    assert(resListStaff1.status === 200 && Array.isArray(resListStaff1.json?.data?.items), 'Staff (Div 1) successfully READS meeting list (200 OK)');

    const resDetailStaff1 = await apiFetch(`/api/weekly-meetings/${meetingIdStaff1}`, 'GET', null, staff1.cookie);
    assert(resDetailStaff1.status === 200 && resDetailStaff1.json?.data?.meeting_id === meetingIdStaff1, 'Staff (Div 1) successfully READS meeting detail (200 OK)');

    // C. Staff Div 1: Upload Document to Meeting
    const mockPdfBuffer = Buffer.from('%PDF-1.4 Mock PDF Content For Testing\n%%EOF');
    const formUploadDoc = new FormData();
    formUploadDoc.append('file', new Blob([mockPdfBuffer], { type: 'application/pdf' }), 'notulen-div1.pdf');

    const resPutDocStaff1 = await apiFetch(`/api/weekly-meetings/${meetingIdStaff1}/document`, 'PUT', formUploadDoc, staff1.cookie);
    assert(resPutDocStaff1.status === 201 || resPutDocStaff1.status === 200, 'Staff (Div 1) successfully UPLOADS meeting document (200/201)');

    // Verify document user_id audit trail
    const [docRow] = await pool.query('SELECT user_id FROM meeting_documents WHERE meeting_id = ?', [meetingIdStaff1]);
    assert(docRow[0]?.user_id === staff1.userId, `Audit trail verified: meeting_documents.user_id = ${staff1.userId} (Staff 1)`);

    // D. Staff Div 2 (Different Division): Download Document
    const resDownloadDocStaff2 = await apiFetch(`/api/weekly-meetings/${meetingIdStaff1}/document/download`, 'GET', null, staff2.cookie);
    assert(resDownloadDocStaff2.status === 200, 'Staff (Div 2, different division) successfully DOWNLOADS meeting document (200 OK)');

    // E. Staff Div 2: Replace Document (via Edit Mode)
    const mockPdfBuffer2 = Buffer.from('%PDF-1.4 Mock PDF Replacement Content\n%%EOF');
    const formReplaceDoc = new FormData();
    formReplaceDoc.append('file', new Blob([mockPdfBuffer2], { type: 'application/pdf' }), 'notulen-div2-rev.pdf');

    const resReplaceDoc = await apiFetch(`/api/weekly-meetings/${meetingIdStaff1}/document`, 'PUT', formReplaceDoc, staff2.cookie);
    assert(resReplaceDoc.status === 200, 'Staff (Div 2, different division) successfully REPLACES meeting document (200 OK)');

    // F. Staff Div 2: Update Meeting metadata
    const formUpdateStaff2 = new FormData();
    formUpdateStaff2.append('meeting_date', '2026-11-04');
    formUpdateStaff2.append('agenda', 'Koordinasi Mingguan (Diperbarui oleh Staff Divisi 2)');
    formUpdateStaff2.append('summary', 'Perubahan catatan notulensi hasil kesepakatan koordinasi lintas divisi.');

    const resUpdateStaff2 = await apiFetch(`/api/weekly-meetings/${meetingIdStaff1}`, 'PUT', formUpdateStaff2, staff2.cookie);
    assert(resUpdateStaff2.status === 200, 'Staff (Div 2, different division) successfully UPDATES meeting metadata (200 OK)');

    // G. Staff Div 1: Delete Meeting Document
    const resDeleteDocStaff1 = await apiFetch(`/api/weekly-meetings/${meetingIdStaff1}/document`, 'DELETE', null, staff1.cookie);
    assert(resDeleteDocStaff1.status === 200, 'Staff (Div 1) successfully DELETES meeting document (200 OK)');

    // H. Staff Div 2: Create Own Meeting
    const formCreateStaff2 = new FormData();
    formCreateStaff2.append('meeting_date', '2026-11-05');
    formCreateStaff2.append('agenda', 'Rapat Komoditas Berkelanjutan oleh Staff Div 2');
    formCreateStaff2.append('summary', 'Pembahasan implementasi lacak balak kelapa sawit rakyat di Riau.');
    formCreateStaff2.append('has_document', 'true');

    const resCreateStaff2 = await apiFetch('/api/weekly-meetings', 'POST', formCreateStaff2, staff2.cookie);
    assert(resCreateStaff2.status === 201, 'Staff (Div 2) successfully CREATES weekly meeting (201 Created)');
    const meetingIdStaff2 = resCreateStaff2.json?.data?.meeting_id;

    // I. Admin: Update & Delete Staff 2's Meeting
    const formUpdateAdmin = new FormData();
    formUpdateAdmin.append('meeting_date', '2026-11-05');
    formUpdateAdmin.append('agenda', 'Rapat Komoditas Berkelanjutan (Ditinjau oleh Admin)');
    formUpdateAdmin.append('summary', 'Catatan telah diverifikasi dan siap diarsipkan dalam sistem.');

    const resUpdateAdmin = await apiFetch(`/api/weekly-meetings/${meetingIdStaff2}`, 'PUT', formUpdateAdmin, admin.cookie);
    assert(resUpdateAdmin.status === 200, 'Admin successfully UPDATES weekly meeting (200 OK)');

    const resDeleteAdmin = await apiFetch(`/api/weekly-meetings/${meetingIdStaff2}`, 'DELETE', null, admin.cookie);
    assert(resDeleteAdmin.status === 200, 'Admin successfully DELETES weekly meeting (200 OK)');

    // J. Super Admin: Create, Update, Delete Meeting
    const formCreateSA = new FormData();
    formCreateSA.append('meeting_date', '2026-11-06');
    formCreateSA.append('agenda', 'All-Hands Meeting Direksi & Seluruh Divisi');
    formCreateSA.append('summary', 'Rapat pleno koordinasi akhir tahun Yayasan Madani Berkelanjutan.');
    formCreateSA.append('has_document', 'true');

    const resCreateSA = await apiFetch('/api/weekly-meetings', 'POST', formCreateSA, superAdmin.cookie);
    assert(resCreateSA.status === 201, 'Super Admin successfully CREATES weekly meeting (201 Created)');
    const meetingIdSA = resCreateSA.json?.data?.meeting_id;

    const resDeleteSA = await apiFetch(`/api/weekly-meetings/${meetingIdSA}`, 'DELETE', null, superAdmin.cookie);
    assert(resDeleteSA.status === 200, 'Super Admin successfully DELETES weekly meeting (200 OK)');

    // K. Staff Div 1: Delete Own Meeting
    const resDeleteStaff1 = await apiFetch(`/api/weekly-meetings/${meetingIdStaff1}`, 'DELETE', null, staff1.cookie);
    assert(resDeleteStaff1.status === 200, 'Staff (Div 1) successfully DELETES weekly meeting (200 OK)');
  }

  // 5. Direktori Contact Person Full CRUD Tests
  console.log('\n--- 5. Direktori Contact Person Full CRUD Tests ---');
  let contactIdStaff1;
  {
    // A. Staff Div 1: Create Contact Person
    const resCreateContact1 = await apiFetch('/api/contact-persons', 'POST', {
      name: 'Prof. Bambang Hero Saharjo',
      organization: 'Fakultas Kehutanan IPB',
      position: 'Pakar Forensik Karhutla',
      category: 'Akademisi',
      classification: 'Eksternal',
      email: `bambang.ipb.${timestamp}@test.org`,
      phone: '+6281298765432',
      country: 'ID',
    }, staff1.cookie);

    assert(resCreateContact1.status === 201, 'Staff (Div 1) successfully CREATES contact person (201 Created)');
    contactIdStaff1 = resCreateContact1.json?.data?.contact_id;
    assert(Number.isInteger(contactIdStaff1), 'Valid contact_id returned');

    // Verify Audit Trail in DB
    const [contactRow] = await pool.query('SELECT user_id FROM contact_persons WHERE contact_id = ?', [contactIdStaff1]);
    assert(contactRow[0]?.user_id === staff1.userId, `Audit trail verified: contact_persons.user_id = ${staff1.userId} (Staff 1)`);

    // B. Staff Div 1: Read Reference Data, List, and Detail
    const resRef = await apiFetch('/api/contact-persons/reference-data', 'GET', null, staff1.cookie);
    assert(resRef.status === 200 && Array.isArray(resRef.json?.data?.categories), 'Staff (Div 1) successfully READS reference data (200 OK)');

    const resList = await apiFetch('/api/contact-persons', 'GET', null, staff1.cookie);
    assert(resList.status === 200 && Array.isArray(resList.json?.data?.items), 'Staff (Div 1) successfully READS contact persons list (200 OK)');

    const resDetail = await apiFetch(`/api/contact-persons/${contactIdStaff1}`, 'GET', null, staff1.cookie);
    assert(resDetail.status === 200 && resDetail.json?.data?.contact_id === contactIdStaff1, 'Staff (Div 1) successfully READS contact person detail (200 OK)');

    // C. Staff Div 2 (Different Division): Update Contact created by Staff 1
    const resUpdateStaff2 = await apiFetch(`/api/contact-persons/${contactIdStaff1}`, 'PUT', {
      position: 'Guru Besar Fakultas Kehutanan IPB',
    }, staff2.cookie);
    assert(resUpdateStaff2.status === 200, 'Staff (Div 2, different division) successfully UPDATES contact person (200 OK)');

    // Verify creator remains immutable
    const [updatedContactRow] = await pool.query('SELECT user_id, position FROM contact_persons WHERE contact_id = ?', [contactIdStaff1]);
    assert(updatedContactRow[0]?.user_id === staff1.userId, 'Security check: creator user_id remains immutable on update');
    assert(updatedContactRow[0]?.position === 'Guru Besar Fakultas Kehutanan IPB', 'Field position successfully updated');

    // D. Staff Div 2: Create Contact Person
    const resCreateContact2 = await apiFetch('/api/contact-persons', 'POST', {
      name: 'Dr. Nur Hidayati',
      organization: 'Kementerian ESDM',
      position: 'Direktur Bioenergi',
      category: 'Pemerintah Pusat',
      classification: 'Eksternal',
      email: `nur.esdm.${timestamp}@test.org`,
      phone: '+6281311223344',
      country: 'ID',
    }, staff2.cookie);
    assert(resCreateContact2.status === 201, 'Staff (Div 2) successfully CREATES contact person (201 Created)');
    const contactIdStaff2 = resCreateContact2.json?.data?.contact_id;

    // E. Admin: Update & Delete Staff 2's Contact
    const resUpdateAdmin = await apiFetch(`/api/contact-persons/${contactIdStaff2}`, 'PUT', {
      classification: 'Internal',
    }, admin.cookie);
    assert(resUpdateAdmin.status === 200, 'Admin successfully UPDATES contact person (200 OK)');

    const resDeleteAdmin = await apiFetch(`/api/contact-persons/${contactIdStaff2}`, 'DELETE', null, admin.cookie);
    assert(resDeleteAdmin.status === 200, 'Admin successfully DELETES contact person (200 OK)');

    // F. Super Admin: Create, Update, Delete Contact
    const resCreateSA = await apiFetch('/api/contact-persons', 'POST', {
      name: 'Linda Rosalina',
      organization: 'TuK INDONESIA',
      position: 'Direktur Eksekutif',
      category: 'CSO',
      classification: 'Eksternal',
      email: `linda.tuk.${timestamp}@test.org`,
      phone: '+6281555667788',
      country: 'ID',
    }, superAdmin.cookie);
    assert(resCreateSA.status === 201, 'Super Admin successfully CREATES contact person (201 Created)');
    const contactIdSA = resCreateSA.json?.data?.contact_id;

    const resDeleteSA = await apiFetch(`/api/contact-persons/${contactIdSA}`, 'DELETE', null, superAdmin.cookie);
    assert(resDeleteSA.status === 200, 'Super Admin successfully DELETES contact person (200 OK)');

    // G. Staff Div 1: Delete Contact
    const resDeleteStaff1 = await apiFetch(`/api/contact-persons/${contactIdStaff1}`, 'DELETE', null, staff1.cookie);
    assert(resDeleteStaff1.status === 200, 'Staff (Div 1) successfully DELETES contact person (200 OK)');
  }

  // 6. Non-Regression & Scope Isolation Checks
  console.log('\n--- 6. Non-Regression & Scope Isolation Checks ---');
  {
    // A. Staff cannot access Kelola Sistem (e.g. POST /api/users)
    const resStaffKelolaSistem = await apiFetch('/api/users', 'POST', {
      email: `hacker_${timestamp}@test.org`,
      full_name: 'Hacker User',
      role_id: 1,
      division_id: 1,
      password: 'password123',
    }, staff1.cookie);
    assert(resStaffKelolaSistem.status === 403, 'Staff is strictly FORBIDDEN (403) from Kelola Sistem /api/users');

    // B. Staff cannot delete documents in document management (Admin only)
    const resStaffHardDelete = await apiFetch('/api/documents/1', 'DELETE', null, staff1.cookie);
    assert(resStaffHardDelete.status === 403, 'Staff is strictly FORBIDDEN (403) from document delete /api/documents/:id');

    // C. Staff cross-division document restriction in document management remains intact
    const formCrossDivDoc = new FormData();
    formCrossDivDoc.append('title', 'Dokumen Cross Divisi');
    formCrossDivDoc.append('module', 'sop');
    formCrossDivDoc.append('section_id', '8'); // Keuangan (Div 5)
    formCrossDivDoc.append('category_id', '1');
    formCrossDivDoc.append('year', '2026');
    formCrossDivDoc.append('file', new Blob([Buffer.from('%PDF-1.4 Mock\n%%EOF')], { type: 'application/pdf' }), 'cross-div.pdf');

    const resStaffCrossDivDoc = await apiFetch('/api/documents', 'POST', formCrossDivDoc, staff1.cookie);
    assert(resStaffCrossDivDoc.status === 403, 'Staff cross-division document restriction (DIVISION_SECTION_PERMISSIONS) remains strictly enforced (403)');
  }

  // 7. Frontend Code & Component Authorization Audits
  console.log('\n--- 7. Frontend Code & Guard Audits ---');
  {
    const rolesFile = fs.readFileSync(path.resolve(__dirname, '../../frontend/lib/auth/roles.ts'), 'utf8');
    assert(rolesFile.includes('export function canManageWeeklyMeetings'), 'roles.ts exports canManageWeeklyMeetings');
    assert(rolesFile.includes('export function canManageContacts'), 'roles.ts exports canManageContacts');

    const kelolaContactPage = fs.readFileSync(path.resolve(__dirname, '../../frontend/app/kelola-contact-person/page.tsx'), 'utf8');
    assert(
      kelolaContactPage.includes('ROLE_ID.STAFF') && kelolaContactPage.includes('ROLE_ID.ADMIN') && kelolaContactPage.includes('ROLE_ID.SUPER_ADMIN'),
      'kelola-contact-person/page.tsx allows ROLE_ID.STAFF, ROLE_ID.ADMIN, and ROLE_ID.SUPER_ADMIN'
    );

    const kcPage = fs.readFileSync(path.resolve(__dirname, '../../frontend/app/knowledge-center/page.tsx'), 'utf8');
    assert(kcPage.includes('canManageContacts(user)'), 'knowledge-center/page.tsx passes canManageContacts(user) to ContactDirectory');

    const wuMadaniPage = fs.readFileSync(path.resolve(__dirname, '../../frontend/app/dashboard/whats-up-madani/page.tsx'), 'utf8');
    assert(wuMadaniPage.includes('canManageWeeklyMeetings(user)'), 'whats-up-madani/page.tsx uses canManageWeeklyMeetings(user)');

    const wuMadaniDetailPage = fs.readFileSync(path.resolve(__dirname, '../../frontend/app/dashboard/whats-up-madani/[id]/page.tsx'), 'utf8');
    assert(wuMadaniDetailPage.includes('canManageWeeklyMeetings(user)'), 'whats-up-madani/[id]/page.tsx uses canManageWeeklyMeetings(user)');

    const wuMadaniModal = fs.readFileSync(path.resolve(__dirname, '../../frontend/components/weekly-meeting/WeeklyMeetingModal.tsx'), 'utf8');
    assert(wuMadaniModal.includes('canManageWeeklyMeetings(user)'), 'WeeklyMeetingModal.tsx uses canManageWeeklyMeetings(user)');

    const contactDir = fs.readFileSync(path.resolve(__dirname, '../../frontend/components/contacts/ContactDirectory.tsx'), 'utf8');
    assert(!contactDir.includes('<Badge variant="admin">ADMINISTRATOR</Badge>'), 'ContactDirectory.tsx does not contain hardcoded ADMINISTRATOR badge');
  }
} finally {
    // Clean up server
    if (server) {
      server.close();
    }
    // Clean up test users
    if (createdUserIds.length > 0) {
      try {
        await pool.query('DELETE FROM sessions WHERE user_id IN (?)', [createdUserIds]);
        await pool.query('DELETE FROM users WHERE user_id IN (?)', [createdUserIds]);
      } catch (err) {
        console.warn('Warning during cleanup of test users:', err.message);
      }
    }
    await pool.end().catch(() => {});
  }

  console.log('\n===============================================================');
  console.log('RBAC VERIFICATION COMPLETED: ALL SCENARIOS PASSED (100%)');
  console.log('===============================================================');
}

runTestSuite()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\n[TEST_FAILURE]', err);
    process.exit(1);
  });
