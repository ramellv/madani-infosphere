'use strict';

/**
 * scripts/test-modul-6.js
 * Automated integration test suite for Module 6:
 * Edit Metadata Dokumen (AC-2.12, AC-4.12, and PRD v0.2 Module 6).
 *
 * Scenarios covered:
 *   1. Unauthenticated and invalid token requests rejected (401 UNAUTHENTICATED).
 *   2. Admin can edit metadata across all modules (Program, KC, SOP) and users (200 OK).
 *   3. Staff can edit own documents within authorized division section (200 OK).
 *   4. Staff rejected when attempting to edit documents owned by other users (403 FORBIDDEN).
 *   5. Staff rejected when attempting to edit documents outside authorized division section (403 FORBIDDEN).
 *   6. Validation coverage: title, description, year, references_link, category_id, tag_ids (400 VALIDATION_ERROR).
 *   7. Immutability of protected columns (file_path, file_name, file_size, file_type, section_id, module, index_status).
 *   8. Atomic tag lifecycle (addition, reduction, clearing, and database junction table integrity).
 *   9. Search service resilience (failure in search index sync does not roll back metadata update).
 *  10. Strict test data isolation and automated pre/post cleanup with zero operational data mutation.
 */

// Force test environment mode before any module loading
process.env.NODE_ENV = 'test';

const http = require('http');
const app = require('../src/app');
const pool = require('../src/db/pool');
const documentRepository = require('../src/repositories/document.repository');
const searchService = require('../src/services/search.service');
const { signAccessToken } = require('../src/utils/tokens');
const { ROLE_ID } = require('../src/constants/roles');
const { assertTestDatabaseIsolated } = require('../src/utils/testGuard');

let server;
let baseUrl;
let testsPassed = 0;
let testsFailed = 0;

const createdDocIds = [];
const createdTagIds = [];

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    testsPassed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    testsFailed++;
  }
}

async function request(path, options = {}) {
  const url = `${baseUrl}${path}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const fetchOptions = {
    method: options.method || 'GET',
    headers,
  };
  if (options.body !== undefined) {
    fetchOptions.body = JSON.stringify(options.body);
  }

  const res = await fetch(url, fetchOptions);
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

async function insertTestDocument({
  userId,
  sectionId,
  categoryId = 1,
  title,
  description = 'Test description for Module 6 test',
  filePath = '/storage/test/mod6/test-document.pdf',
  fileName = 'test-modul-6-initial.pdf',
  fileType = 'application/pdf',
  fileSize = 10240,
  indexStatus = 'pending',
  module = 'program',
  year = 2026,
  referencesLink = 'https://example.com/initial-ref',
}) {
  const insertId = await documentRepository.create({
    userId,
    sectionId,
    categoryId,
    title,
    description,
    filePath,
    fileName,
    fileType,
    fileSize,
    indexStatus,
    module,
    year,
    referencesLink,
  });
  createdDocIds.push(insertId);
  return insertId;
}

async function createTestTag(suffix) {
  const tagName = `test_mod6_${Date.now()}_${suffix}`;
  const [res] = await pool.query('INSERT INTO tags (tag_name) VALUES (?)', [tagName]);
  const tagId = res.insertId;
  createdTagIds.push(tagId);
  return tagId;
}

async function cleanupTestData() {
  // 1. Remove tracked document junction entries and records
  if (createdDocIds.length > 0) {
    await pool.query('DELETE FROM document_tags WHERE document_id IN (?)', [createdDocIds]);
    await pool.query('DELETE FROM documents WHERE document_id IN (?)', [createdDocIds]);
  }

  // 2. Remove tracked tags
  if (createdTagIds.length > 0) {
    await pool.query('DELETE FROM document_tags WHERE tag_id IN (?)', [createdTagIds]);
    await pool.query('DELETE FROM tags WHERE tag_id IN (?)', [createdTagIds]);
  }

  // 3. Fallback pattern cleanup to ensure no orphan test data remains
  await pool.query(
    "DELETE FROM document_tags WHERE document_id IN (SELECT document_id FROM documents WHERE title LIKE '[TEST-MODUL-6]%')"
  );
  await pool.query("DELETE FROM documents WHERE title LIKE '[TEST-MODUL-6]%'");
  await pool.query("DELETE FROM tags WHERE tag_name LIKE 'test_mod6_%'");
}

async function run() {
  console.log('===============================================================');
  console.log('RUNNING MODULE 6: EDIT DOKUMEN AUTOMATED INTEGRATION TEST SUITE');
  console.log('===============================================================\n');

  // 0. Preflight safety guard: enforce test isolation before ANY mutation or query
  await assertTestDatabaseIsolated(pool);

  // Pre-cleanup in case previous aborted execution left test records
  await cleanupTestData();

  // Start temporary HTTP test server on an ephemeral port
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      console.log(`Test HTTP server running at ${baseUrl}\n`);
      resolve();
    });
  });

  try {
    // Known test identities:
    // Admin (user_id: 1, role_id: 1, division_id: 9)
    // Staff 1 (user_id: 12, role_id: 2, division_id: 1 -> Section 1)
    // Staff 2 (user_id: 20, role_id: 2, division_id: 9 -> Sections [5, 7, 11])
    const adminToken = signAccessToken({ userId: 1, roleId: ROLE_ID.ADMIN });
    const staff1Token = signAccessToken({ userId: 12, roleId: ROLE_ID.STAFF });
    const staff2Token = signAccessToken({ userId: 20, roleId: ROLE_ID.STAFF });

    // Seed temporary isolated test documents
    // Doc A: Owned by Staff 1 (user 12), Program module, Section 1 (allowed for Staff 1)
    const docStaff1ProgId = await insertTestDocument({
      userId: 12,
      sectionId: 1,
      categoryId: 1,
      title: '[TEST-MODUL-6] Staff1 Program Section 1 Doc',
      description: 'Initial description',
      module: 'program',
      year: 2026,
    });

    // Doc B: Owned by Staff 1 (user 12), Program module, Section 2 (OUTSIDE Staff 1 section 1)
    const docStaff1WrongSecId = await insertTestDocument({
      userId: 12,
      sectionId: 2,
      categoryId: 1,
      title: '[TEST-MODUL-6] Staff1 Wrong Section Doc',
      description: 'Staff 1 owns it but section is 2',
      module: 'program',
      year: 2026,
    });

    // Doc C: Owned by Staff 2 (user 20), Knowledge Center, Section 5
    const docStaff2KCId = await insertTestDocument({
      userId: 20,
      sectionId: 5,
      categoryId: 2,
      title: '[TEST-MODUL-6] Staff2 KC Section 5 Doc',
      description: 'Knowledge Center doc uploaded by Staff 2',
      module: 'knowledge_center',
      year: 2025,
    });

    // Doc D: Owned by Admin (user 1), SOP module, Section 8
    const docAdminSOPId = await insertTestDocument({
      userId: 1,
      sectionId: 8,
      categoryId: 3,
      title: '[TEST-MODUL-6] Admin SOP Section 8 Doc',
      description: 'SOP doc uploaded by Admin',
      module: 'sop',
      year: 2024,
    });

    // Doc E: For Immutability verification
    const docImmutabilityId = await insertTestDocument({
      userId: 1,
      sectionId: 1,
      categoryId: 1,
      title: '[TEST-MODUL-6] Protected Columns Doc',
      description: 'Immutability test',
      filePath: '/storage/documents/2026/protected-original.pdf',
      fileName: 'protected-original.pdf',
      fileType: 'application/pdf',
      fileSize: 12345,
      indexStatus: 'pending',
      module: 'program',
      year: 2026,
    });

    // -----------------------------------------------------------------
    // Group 1: Authentication & Missing Auth Guards (AC-0.1, AC-1.4)
    // -----------------------------------------------------------------
    console.log('--- Group 1: Authentication & Missing Auth Guards ---');

    const unauthRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      body: { title: '[TEST-MODUL-6] Unauthenticated Attempt' },
    });
    assert(unauthRes.status === 401, 'Unauthenticated PATCH /api/documents/:id returns 401');
    assert(unauthRes.body?.error?.code === 'UNAUTHENTICATED', 'Error code is UNAUTHENTICATED');

    const invalidTokenRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: 'invalid.bearer.token.jwt',
      body: { title: '[TEST-MODUL-6] Invalid Token Attempt' },
    });
    assert(invalidTokenRes.status === 401, 'Invalid Bearer token returns 401');
    assert(invalidTokenRes.body?.error?.code === 'UNAUTHENTICATED', 'Error code is UNAUTHENTICATED on invalid token');

    // -----------------------------------------------------------------
    // Group 2: Role & Cross-Module Admin Authorization (AC-2.12, AC-4.12)
    // -----------------------------------------------------------------
    console.log('\n--- Group 2: Admin Cross-Module & Cross-User Permissions ---');

    // Admin updates Program document owned by Staff 1
    const adminUpdateProg = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: adminToken,
      body: {
        title: '[TEST-MODUL-6] Admin Updated Staff1 Prog Doc',
        description: 'Updated by Admin successfully',
        year: 2025,
        references_link: 'https://example.com/admin-prog-ref',
      },
    });
    assert(adminUpdateProg.status === 200, 'Admin can update Program document owned by Staff (HTTP 200)');
    assert(adminUpdateProg.body?.data?.updated === true, 'Response contains data.updated: true');

    const [dbProgRows] = await pool.query(
      'SELECT title, description, year, references_link FROM documents WHERE document_id = ?',
      [docStaff1ProgId]
    );
    assert(
      dbProgRows[0]?.title === '[TEST-MODUL-6] Admin Updated Staff1 Prog Doc' &&
        dbProgRows[0]?.year === 2025 &&
        dbProgRows[0]?.references_link === 'https://example.com/admin-prog-ref',
      'Database verifies Program metadata updated by Admin'
    );

    // Admin updates Knowledge Center document
    const adminUpdateKC = await request(`/api/documents/${docStaff2KCId}`, {
      method: 'PATCH',
      token: adminToken,
      body: {
        title: '[TEST-MODUL-6] Admin Updated KC Doc',
        category_id: 3,
      },
    });
    assert(adminUpdateKC.status === 200, 'Admin can update Knowledge Center document (HTTP 200)');
    const [dbKCRows] = await pool.query(
      'SELECT title, category_id FROM documents WHERE document_id = ?',
      [docStaff2KCId]
    );
    assert(
      dbKCRows[0]?.title === '[TEST-MODUL-6] Admin Updated KC Doc' && dbKCRows[0]?.category_id === 3,
      'Database verifies KC metadata and category updated by Admin'
    );

    // Admin updates SOP document
    const adminUpdateSOP = await request(`/api/documents/${docAdminSOPId}`, {
      method: 'PATCH',
      token: adminToken,
      body: {
        title: '[TEST-MODUL-6] Admin Updated SOP Doc',
        year: 2023,
      },
    });
    assert(adminUpdateSOP.status === 200, 'Admin can update SOP document (HTTP 200)');
    const [dbSOPRows] = await pool.query('SELECT title, year FROM documents WHERE document_id = ?', [
      docAdminSOPId,
    ]);
    assert(
      dbSOPRows[0]?.title === '[TEST-MODUL-6] Admin Updated SOP Doc' && dbSOPRows[0]?.year === 2023,
      'Database verifies SOP metadata updated by Admin'
    );

    // -----------------------------------------------------------------
    // Group 3: Staff Ownership & Division Section Permissions
    // -----------------------------------------------------------------
    console.log('\n--- Group 3: Staff Ownership & Division Boundaries ---');

    // Staff 1 edits own document in allowed section 1
    const staffSelfUpdate = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: {
        title: '[TEST-MODUL-6] Staff1 Self Updated Title',
        description: 'Self-updated by Staff 1 in section 1',
      },
    });
    assert(staffSelfUpdate.status === 200, 'Staff can update own document in authorized section (HTTP 200)');
    const [dbSelfRows] = await pool.query('SELECT title, description FROM documents WHERE document_id = ?', [
      docStaff1ProgId,
    ]);
    assert(
      dbSelfRows[0]?.title === '[TEST-MODUL-6] Staff1 Self Updated Title',
      'Database verifies Staff 1 self-update persisted'
    );

    // Staff 1 attempts to edit document owned by Staff 2 (Knowledge Center) -> 403 FORBIDDEN
    const staffCrossUserKC = await request(`/api/documents/${docStaff2KCId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { title: '[TEST-MODUL-6] Illegal Cross User Edit' },
    });
    assert(staffCrossUserKC.status === 403, 'Staff rejected with 403 when editing document owned by another user');
    assert(staffCrossUserKC.body?.error?.code === 'FORBIDDEN', 'Error code is FORBIDDEN');
    assert(
      staffCrossUserKC.body?.error?.message?.includes('hanya dapat mengedit dokumen milik Anda sendiri'),
      'Error message enforces ownership requirement'
    );

    // Staff 1 attempts to edit document owned by Admin (SOP) -> 403 FORBIDDEN
    const staffEditAdminDoc = await request(`/api/documents/${docAdminSOPId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { title: '[TEST-MODUL-6] Illegal Staff Edit on Admin Doc' },
    });
    assert(staffEditAdminDoc.status === 403, 'Staff rejected with 403 when editing document owned by Admin');

    // Staff 1 attempts to edit own document located in section outside division authority -> 403 FORBIDDEN
    const staffWrongSecRes = await request(`/api/documents/${docStaff1WrongSecId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { title: '[TEST-MODUL-6] Illegal Section Edit' },
    });
    assert(
      staffWrongSecRes.status === 403,
      'Staff rejected with 403 when editing document outside authorized division section'
    );
    assert(
      staffWrongSecRes.body?.error?.message?.includes('tidak memiliki kewenangan mengedit dokumen di luar seksi divisi'),
      'Error message enforces division section authority'
    );
    const [dbWrongSecRows] = await pool.query('SELECT title FROM documents WHERE document_id = ?', [
      docStaff1WrongSecId,
    ]);
    assert(
      dbWrongSecRows[0]?.title === '[TEST-MODUL-6] Staff1 Wrong Section Doc',
      'Database verifies document outside division section was NOT modified'
    );

    // Non-existent document ID -> 404 NOT_FOUND
    const notFoundRes = await request('/api/documents/9999999', {
      method: 'PATCH',
      token: adminToken,
      body: { title: '[TEST-MODUL-6] Non Existent Doc' },
    });
    assert(notFoundRes.status === 404, 'Non-existent document ID returns 404 NOT_FOUND');
    assert(notFoundRes.body?.error?.code === 'NOT_FOUND', 'Error code is NOT_FOUND');

    // -----------------------------------------------------------------
    // Group 4: Field Validation Coverage (400 VALIDATION_ERROR)
    // -----------------------------------------------------------------
    console.log('\n--- Group 4: Metadata Field Validations ---');

    // Title validation: empty string / whitespace only
    const emptyTitleRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { title: '     ' },
    });
    assert(emptyTitleRes.status === 400, 'Whitespace title rejected with 400 VALIDATION_ERROR');
    assert(emptyTitleRes.body?.error?.details?.[0]?.field === 'title', 'Error detail indicates title field');

    // Title validation: too short (< 3 chars)
    const shortTitleRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { title: 'AB' },
    });
    assert(shortTitleRes.status === 400, 'Short title (< 3 chars) rejected with 400');

    // Title validation: too long (> 255 chars)
    const longTitleRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { title: 'A'.repeat(256) },
    });
    assert(longTitleRes.status === 400, 'Long title (> 255 chars) rejected with 400');

    // Description validation: too long (> 2000 chars)
    const longDescRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { description: 'D'.repeat(2001) },
    });
    assert(longDescRes.status === 400, 'Description > 2000 chars rejected with 400');

    // Description validation: clearing description with empty string
    const clearDescRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { description: '' },
    });
    assert(clearDescRes.status === 200, 'Clearing description with empty string is allowed (HTTP 200)');
    const [clearedDescRows] = await pool.query('SELECT description FROM documents WHERE document_id = ?', [
      docStaff1ProgId,
    ]);
    assert(clearedDescRows[0]?.description === null, 'Database verifies description set to NULL');

    // Year validation: year < 1901
    const lowYearRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { year: 1900 },
    });
    assert(lowYearRes.status === 400, 'Year < 1901 rejected with 400');

    // Year validation: year > 2155
    const highYearRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { year: 2156 },
    });
    assert(highYearRes.status === 400, 'Year > 2155 rejected with 400');

    // Year validation: invalid non-numeric year
    const invalidYearRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { year: 'not-a-year' },
    });
    assert(invalidYearRes.status === 400, 'Non-numeric year rejected with 400');

    // References link validation: malformed URL
    const badUrlRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { references_link: 'not_a_valid_url' },
    });
    assert(badUrlRes.status === 400, 'Malformed references_link URL rejected with 400');

    // References link validation: URL length > 255 chars
    const longUrlRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { references_link: 'https://example.com/' + 'x'.repeat(250) },
    });
    assert(longUrlRes.status === 400, 'References_link > 255 chars rejected with 400');

    // Category ID validation: non-existent category
    const badCatRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { category_id: 999999 },
    });
    assert(badCatRes.status === 400, 'Non-existent category_id rejected with 400');

    // Category ID validation: invalid type
    const invalidCatTypeRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { category_id: 'invalid-id' },
    });
    assert(invalidCatTypeRes.status === 400, 'Invalid category_id type rejected with 400');

    // Tag IDs validation: non-existent tag ID
    const badTagRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { tag_ids: [999999] },
    });
    assert(badTagRes.status === 400, 'Non-existent tag_id rejected with 400');

    // -----------------------------------------------------------------
    // Group 5: Immutability of Protected Fields
    // -----------------------------------------------------------------
    console.log('\n--- Group 5: Immutability of Protected Columns ---');

    const tamperingPayload = {
      title: '[TEST-MODUL-6] Protected Columns Valid Title',
      file_name: 'malicious.exe',
      file_path: '/etc/shadow',
      file_size: 9999999,
      file_type: 'application/x-msdownload',
      section_id: 999,
      module: 'sop',
      index_status: 'indexed',
    };

    const tamperRes = await request(`/api/documents/${docImmutabilityId}`, {
      method: 'PATCH',
      token: adminToken,
      body: tamperingPayload,
    });
    assert(tamperRes.status === 200, 'PATCH returns 200 for valid metadata while ignoring protected fields');

    const [dbTamperRows] = await pool.query(
      `SELECT title, file_name, file_path, file_size, file_type, section_id, module, index_status
       FROM documents WHERE document_id = ?`,
      [docImmutabilityId]
    );
    const row = dbTamperRows[0];
    assert(row?.title === '[TEST-MODUL-6] Protected Columns Valid Title', 'Allowed title field was updated');
    assert(row?.file_name === 'protected-original.pdf', 'Protected file_name remained unchanged');
    assert(row?.file_path === '/storage/documents/2026/protected-original.pdf', 'Protected file_path remained unchanged');
    assert(Number(row?.file_size) === 12345, 'Protected file_size remained unchanged');
    assert(row?.file_type === 'application/pdf', 'Protected file_type remained unchanged');
    assert(Number(row?.section_id) === 1, 'Protected section_id remained unchanged');
    assert(row?.module === 'program', 'Protected module remained unchanged');
    assert(row?.index_status === 'pending', 'Protected index_status remained unchanged');

    // -----------------------------------------------------------------
    // Group 6: Atomic Tag Management & Lifecycle
    // -----------------------------------------------------------------
    console.log('\n--- Group 6: Atomic Tag Updates (Junction Table document_tags) ---');

    const tagA = await createTestTag('A');
    const tagB = await createTestTag('B');
    const tagC = await createTestTag('C');

    // Step 6a: Set initial tags [tagA, tagB]
    const initialTagsRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { tag_ids: [tagA, tagB] },
    });
    assert(initialTagsRes.status === 200, 'Initial tag assignment succeeded (HTTP 200)');
    const [tagsRowsA] = await pool.query(
      'SELECT tag_id FROM document_tags WHERE document_id = ? ORDER BY tag_id ASC',
      [docStaff1ProgId]
    );
    const initialTagIds = tagsRowsA.map((r) => r.tag_id);
    assert(
      initialTagIds.length === 2 && initialTagIds.includes(tagA) && initialTagIds.includes(tagB),
      'Database verifies initial tags [tagA, tagB] in document_tags'
    );

    // Step 6b: Replace/add tag -> [tagB, tagC] (tagA removed, tagC added)
    const replaceTagsRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { tag_ids: [tagB, tagC] },
    });
    assert(replaceTagsRes.status === 200, 'Tag update [tagB, tagC] succeeded (HTTP 200)');
    const [tagsRowsB] = await pool.query(
      'SELECT tag_id FROM document_tags WHERE document_id = ? ORDER BY tag_id ASC',
      [docStaff1ProgId]
    );
    const updatedTagIds = tagsRowsB.map((r) => r.tag_id);
    assert(
      updatedTagIds.length === 2 &&
        !updatedTagIds.includes(tagA) &&
        updatedTagIds.includes(tagB) &&
        updatedTagIds.includes(tagC),
      'Database verifies tagA removed and tagC added'
    );

    // Step 6c: Reduce tag -> [tagB]
    const reduceTagsRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { tag_ids: [tagB] },
    });
    assert(reduceTagsRes.status === 200, 'Tag reduction to [tagB] succeeded (HTTP 200)');
    const [tagsRowsC] = await pool.query(
      'SELECT tag_id FROM document_tags WHERE document_id = ?',
      [docStaff1ProgId]
    );
    assert(
      tagsRowsC.length === 1 && tagsRowsC[0]?.tag_id === tagB,
      'Database verifies only tagB remains in document_tags'
    );

    // Step 6d: Clear all tags -> []
    const clearTagsRes = await request(`/api/documents/${docStaff1ProgId}`, {
      method: 'PATCH',
      token: staff1Token,
      body: { tag_ids: [] },
    });
    assert(clearTagsRes.status === 200, 'Clearing all tags succeeded (HTTP 200)');
    const [tagsRowsD] = await pool.query(
      'SELECT tag_id FROM document_tags WHERE document_id = ?',
      [docStaff1ProgId]
    );
    assert(tagsRowsD.length === 0, 'Database verifies all tags removed from document_tags');

    // -----------------------------------------------------------------
    // Group 7: Search Service Resilience / Degraded Mode
    // -----------------------------------------------------------------
    console.log('\n--- Group 7: Search Service Trigger & Resilience ---');

    // Create a document marked as 'indexed' so updateDocument attempts to trigger searchService.indexDocument
    const docForIndexTest = await insertTestDocument({
      userId: 1,
      sectionId: 1,
      categoryId: 1,
      title: '[TEST-MODUL-6] Search Index Resilience Doc',
      indexStatus: 'indexed',
      module: 'program',
      year: 2026,
    });

    // Temporarily mock searchService.indexDocument in-memory to simulate failure/exception
    const originalIndexDocument = searchService.indexDocument;
    let searchServiceInvoked = false;
    searchService.indexDocument = async (id) => {
      searchServiceInvoked = true;
      throw new Error('Simulated FastAPI Search Service network timeout/failure');
    };

    try {
      const resilienceRes = await request(`/api/documents/${docForIndexTest}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          title: '[TEST-MODUL-6] Updated During Search Service Downtime',
          description: 'Metadata update must commit even if search re-indexing fails',
        },
      });

      assert(resilienceRes.status === 200, 'PATCH returns 200 despite search service rejection');
      assert(resilienceRes.body?.data?.updated === true, 'Response confirms metadata updated');
      assert(searchServiceInvoked === true, 'Search service re-indexing trigger was attempted');

      const [dbResilienceRows] = await pool.query(
        'SELECT title, description FROM documents WHERE document_id = ?',
        [docForIndexTest]
      );
      assert(
        dbResilienceRows[0]?.title === '[TEST-MODUL-6] Updated During Search Service Downtime',
        'Database update successfully committed and was NOT rolled back by search service error'
      );
    } finally {
      searchService.indexDocument = originalIndexDocument;
    }
  } finally {
    // -----------------------------------------------------------------
    // Group 8: Clean Teardown & Isolation Verification
    // -----------------------------------------------------------------
    console.log('\n--- Group 8: Clean Teardown & Isolation Verification ---');

    await cleanupTestData();

    const [remainingDocs] = await pool.query(
      "SELECT COUNT(*) AS total FROM documents WHERE title LIKE '[TEST-MODUL-6]%'"
    );
    assert(remainingDocs[0]?.total === 0, 'All temporary test documents completely cleaned up from database');

    const [remainingTags] = await pool.query(
      "SELECT COUNT(*) AS total FROM tags WHERE tag_name LIKE 'test_mod6_%'"
    );
    assert(remainingTags[0]?.total === 0, 'All temporary test tags completely cleaned up from database');

    if (server) {
      server.close();
    }
  }

  console.log('\n===============================================================');
  console.log(`TEST SUMMARY: ${testsPassed} PASSED, ${testsFailed} FAILED`);
  console.log('===============================================================');

  process.exit(testsFailed === 0 ? 0 : 1);
}

run().catch((err) => {
  console.error('Fatal test error in test-modul-6.js:', err);
  process.exit(1);
});
