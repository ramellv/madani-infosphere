'use strict';

/**
 * scripts/test-modul-5a.js
 * Automated test suite for Module 5A: Category & Tag Management (Kelola Sistem).
 */

// Force test environment mode before any module loading
process.env.NODE_ENV = 'test';

const http = require('http');
const app = require('../src/app');
const pool = require('../src/db/pool');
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
  if (options.body) {
    fetchOptions.body = JSON.stringify(options.body);
  }

  const res = await fetch(url, fetchOptions);
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

async function run() {
  console.log('===============================================================');
  console.log('RUNNING MODULE 5A: CATEGORY & TAG MANAGEMENT TEST SUITE');
  console.log('===============================================================\n');

  // 0. Preflight safety guard: enforce test isolation before any server or DB access
  await assertTestDatabaseIsolated(pool);

  // Start temporary test server
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      console.log(`Test server running at ${baseUrl}\n`);
      resolve();
    });
  });

  try {
    const superAdminToken = signAccessToken({ userId: 1, roleId: ROLE_ID.SUPER_ADMIN });
    const adminToken = signAccessToken({ userId: 11, roleId: ROLE_ID.ADMIN });
    const staffToken = signAccessToken({ userId: 12, roleId: ROLE_ID.STAFF });

    // -------------------------------------------------------------
    // Test Group 1: Authentication & Authorization Guards
    // -------------------------------------------------------------
    console.log('--- Test Group 1: Auth & Role Guards ---');

    const unauthCat = await request('/api/categories');
    assert(unauthCat.status === 401, 'Unauthenticated GET /api/categories returns 401');

    const unauthTag = await request('/api/tags');
    assert(unauthTag.status === 401, 'Unauthenticated GET /api/tags returns 401');

    // Staff role guards: mutations forbidden (403)
    const staffPostCat = await request('/api/categories', {
      method: 'POST',
      token: staffToken,
      body: { category_name: 'Test Staff Cat' },
    });
    assert(staffPostCat.status === 403, 'Staff POST /api/categories returns 403 FORBIDDEN');

    const staffPutCat = await request('/api/categories/1', {
      method: 'PUT',
      token: staffToken,
      body: { category_name: 'Hacked Workplan' },
    });
    assert(staffPutCat.status === 403, 'Staff PUT /api/categories/:id returns 403 FORBIDDEN');

    const staffDelCat = await request('/api/categories/1', {
      method: 'DELETE',
      token: staffToken,
    });
    assert(staffDelCat.status === 403, 'Staff DELETE /api/categories/:id returns 403 FORBIDDEN');

    const staffPostTag = await request('/api/tags', {
      method: 'POST',
      token: staffToken,
      body: { tag_name: 'staff_tag' },
    });
    assert(staffPostTag.status === 403, 'Staff POST /api/tags returns 403 FORBIDDEN');

    const staffPutTag = await request('/api/tags/7', {
      method: 'PUT',
      token: staffToken,
      body: { tag_name: 'hacked_tag' },
    });
    assert(staffPutTag.status === 403, 'Staff PUT /api/tags/:id returns 403 FORBIDDEN');

    const staffDelTag = await request('/api/tags/7', {
      method: 'DELETE',
      token: staffToken,
    });
    assert(staffDelTag.status === 403, 'Staff DELETE /api/tags/:id returns 403 FORBIDDEN');

    // Admin role guards: system management mutations forbidden for Admin (403)
    const adminPostCat = await request('/api/categories', {
      method: 'POST',
      token: adminToken,
      body: { category_name: 'Test Admin Cat' },
    });
    assert(adminPostCat.status === 403, 'Admin POST /api/categories returns 403 FORBIDDEN');

    const adminPostTag = await request('/api/tags', {
      method: 'POST',
      token: adminToken,
      body: { tag_name: 'admin_tag' },
    });
    assert(adminPostTag.status === 403, 'Admin POST /api/tags returns 403 FORBIDDEN');

    // -------------------------------------------------------------
    // Test Group 2: Categories Read & Upload Form Compatibility
    // -------------------------------------------------------------
    console.log('\n--- Test Group 2: Categories Read & Form Compatibility ---');

    const adminGetCats = await request('/api/categories', { token: adminToken });
    assert(adminGetCats.status === 200, 'Admin GET /api/categories returns 200');
    assert(Array.isArray(adminGetCats.body?.data), 'Response body contains array data');
    const firstCat = adminGetCats.body?.data?.[0];
    assert(
      firstCat && firstCat.category_id && firstCat.category_name !== undefined,
      'Category item maintains required fields (category_id, category_name) for upload forms'
    );
    assert(
      firstCat && firstCat.document_count !== undefined,
      'Category item includes document_count for Admin management'
    );

    const staffGetCats = await request('/api/categories', { token: staffToken });
    assert(staffGetCats.status === 200, 'Staff GET /api/categories returns 200 (upload form access)');

    // -------------------------------------------------------------
    // Test Group 3: Categories CRUD & Validation (Super Admin)
    // -------------------------------------------------------------
    console.log('\n--- Test Group 3: Category CRUD & Validation ---');

    // Validation: empty name
    const emptyCat = await request('/api/categories', {
      method: 'POST',
      token: superAdminToken,
      body: { category_name: '   ' },
    });
    assert(emptyCat.status === 400, 'POST /api/categories with empty name returns 400');
    assert(emptyCat.body?.error?.code === 'VALIDATION_ERROR', 'Error code is VALIDATION_ERROR');

    // Validation: duplicate name
    const dupCat = await request('/api/categories', {
      method: 'POST',
      token: superAdminToken,
      body: { category_name: 'Workplan' },
    });
    assert(dupCat.status === 400, 'POST /api/categories with duplicate name returns 400');
    assert(
      dupCat.body?.error?.message?.includes('sudah ada') || dupCat.body?.error?.message?.includes('sudah digunakan'),
      'Clear duplicate category message returned'
    );

    // Create unique category
    const uniqueCatName = `Kategori Uji ${Date.now()}`;
    const createCat = await request('/api/categories', {
      method: 'POST',
      token: superAdminToken,
      body: {
        category_name: uniqueCatName,
        description: 'Deskripsi pengujian otomatis Modul 5A',
      },
    });
    assert(createCat.status === 201, 'POST /api/categories creates new category (201)');
    const createdCatId = createCat.body?.data?.category_id;
    assert(createdCatId > 0, `Created category ID is valid: ${createdCatId}`);
    assert(createCat.body?.data?.category_name === uniqueCatName, 'Created category has correct name');

    // Update created category
    const updatedCatName = `${uniqueCatName} Edit`;
    const updateCat = await request(`/api/categories/${createdCatId}`, {
      method: 'PUT',
      token: superAdminToken,
      body: {
        category_name: updatedCatName,
        description: 'Deskripsi telah diperbarui',
      },
    });
    assert(updateCat.status === 200, 'PUT /api/categories/:id updates category (200)');
    assert(updateCat.body?.data?.category_name === updatedCatName, 'Category name updated properly');

    // Controlled Delete Prevention on Category with documents (Category ID 3 has documents)
    const deleteCatWithDocs = await request('/api/categories/3', {
      method: 'DELETE',
      token: superAdminToken,
    });
    assert(deleteCatWithDocs.status === 400, 'DELETE category with linked documents returns 400');
    assert(
      deleteCatWithDocs.body?.error?.message?.includes('tidak dapat dihapus') &&
        deleteCatWithDocs.body?.error?.message?.includes('dokumen'),
      'Controlled error message specifies document count constraint'
    );

    // Delete newly created empty category
    const deleteEmptyCat = await request(`/api/categories/${createdCatId}`, {
      method: 'DELETE',
      token: superAdminToken,
    });
    assert(deleteEmptyCat.status === 200, 'DELETE empty category returns 200 OK');
    assert(deleteEmptyCat.body?.data?.category_id === createdCatId, 'Delete response contains category_id');

    // -------------------------------------------------------------
    // Test Group 4: Tags Read & Form Compatibility
    // -------------------------------------------------------------
    console.log('\n--- Test Group 4: Tags Read & Form Compatibility ---');

    const adminGetTags = await request('/api/tags', { token: adminToken });
    assert(adminGetTags.status === 200, 'Admin GET /api/tags returns 200');
    assert(Array.isArray(adminGetTags.body?.data), 'Response body contains array data');
    const firstTag = adminGetTags.body?.data?.[0];
    assert(
      firstTag && firstTag.tag_id && firstTag.tag_name !== undefined,
      'Tag item maintains required fields (tag_id, tag_name) for upload forms'
    );
    assert(
      firstTag && firstTag.document_count !== undefined,
      'Tag item includes document_count for Admin management'
    );

    const staffGetTags = await request('/api/tags', { token: staffToken });
    assert(staffGetTags.status === 200, 'Staff GET /api/tags returns 200 (upload form access)');

    // -------------------------------------------------------------
    // Test Group 5: Tags CRUD & Validation (Super Admin)
    // -------------------------------------------------------------
    console.log('\n--- Test Group 5: Tag CRUD & Validation ---');

    // Validation: empty tag name
    const emptyTag = await request('/api/tags', {
      method: 'POST',
      token: superAdminToken,
      body: { tag_name: '   ' },
    });
    assert(emptyTag.status === 400, 'POST /api/tags with empty name returns 400');
    assert(emptyTag.body?.error?.code === 'VALIDATION_ERROR', 'Error code is VALIDATION_ERROR');

    // Validation: invalid characters
    const specialCharTag = await request('/api/tags', {
      method: 'POST',
      token: superAdminToken,
      body: { tag_name: '@@@###$$$' },
    });
    assert(specialCharTag.status === 400, 'POST /api/tags with special characters rejected with 400');
    assert(
      specialCharTag.body?.error?.details?.[0]?.message?.includes('hanya boleh mengandung huruf') ||
        specialCharTag.body?.error?.message?.includes('hanya boleh mengandung huruf'),
      'Clear invalid character message returned for tags'
    );

    // Validation: tag without alphanumeric characters (e.g. underscores only)
    const underscoreOnlyTag = await request('/api/tags', {
      method: 'POST',
      token: superAdminToken,
      body: { tag_name: '_____' },
    });
    assert(underscoreOnlyTag.status === 400, 'POST /api/tags without alphanumeric characters rejected with 400');

    // Validation: duplicate tag name
    const dupTag = await request('/api/tags', {
      method: 'POST',
      token: superAdminToken,
      body: { tag_name: 'emisi' },
    });
    assert(dupTag.status === 400, 'POST /api/tags with duplicate name returns 400');
    assert(
      dupTag.body?.error?.message?.includes('sudah ada') || dupTag.body?.error?.message?.includes('sudah digunakan'),
      'Clear duplicate tag message returned'
    );

    // Create unique tag with normalization (spaces to underscore, lowercase)
    const uniqueTagName = `tag_uji_${Date.now()}`;
    const createTag = await request('/api/tags', {
      method: 'POST',
      token: superAdminToken,
      body: { tag_name: uniqueTagName },
    });
    assert(createTag.status === 201, 'POST /api/tags creates new tag (201)');
    const createdTagId = createTag.body?.data?.tag_id;
    assert(createdTagId > 0, `Created tag ID is valid: ${createdTagId}`);
    assert(createTag.body?.data?.tag_name === uniqueTagName, 'Created tag has normalized name');

    // Update created tag
    const updatedTagName = `${uniqueTagName}_rev`;
    const updateTag = await request(`/api/tags/${createdTagId}`, {
      method: 'PUT',
      token: superAdminToken,
      body: { tag_name: updatedTagName },
    });
    assert(updateTag.status === 200, 'PUT /api/tags/:id updates tag (200)');
    assert(updateTag.body?.data?.tag_name === updatedTagName, 'Tag name updated properly');

    // Delete created tag
    const deleteTag = await request(`/api/tags/${createdTagId}`, {
      method: 'DELETE',
      token: superAdminToken,
    });
    assert(deleteTag.status === 200, 'DELETE tag returns 200 OK');
    assert(deleteTag.body?.data?.tag_id === createdTagId, 'Delete response contains tag_id');
    assert(deleteTag.body?.data?.affected_documents !== undefined, 'Delete response reports affected_documents unlinked');

    // -------------------------------------------------------------
    // Test Group 6: Target ID Verification & 404 Not Found Handling
    // -------------------------------------------------------------
    console.log('\n--- Test Group 6: Target ID Verification & 404 Handling ---');

    const notFoundCat = await request('/api/categories/999999', { token: adminToken });
    assert(notFoundCat.status === 404, 'GET /api/categories/:id non-existent returns 404 NOT_FOUND');

    const invalidCatId = await request('/api/categories/abc', { token: adminToken });
    assert(invalidCatId.status === 400, 'GET /api/categories/:id with non-numeric ID returns 400');

    const notFoundTag = await request('/api/tags/999999', { token: adminToken });
    assert(notFoundTag.status === 404, 'GET /api/tags/:id non-existent returns 404 NOT_FOUND');

    const invalidTagId = await request('/api/tags/abc', { token: adminToken });
    assert(invalidTagId.status === 400, 'GET /api/tags/:id with non-numeric ID returns 400');
  } finally {
    if (server) {
      server.close();
    }
    await pool.end().catch(() => {});
  }

  console.log('\n===============================================================');
  console.log(`TEST SUMMARY: ${testsPassed} passed, ${testsFailed} failed`);
  console.log('===============================================================');

  if (testsFailed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

run().catch(async (err) => {
  console.error('Fatal test error:', err);
  if (server) server.close();
  await pool.end().catch(() => {});
  process.exit(1);
});
