'use strict';

/**
 * scripts/test-contact-persons.js
 * Automated integration test suite for GET /api/contact-persons (Module 4B Backend).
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
  const headers = { ...(options.headers || {}) };
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
  });

  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

async function run() {
  console.log('===============================================================');
  console.log('RUNNING CONTACT PERSONS ENDPOINT TEST SUITE');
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
    const adminToken = signAccessToken({ userId: 1, roleId: ROLE_ID.ADMIN });
    const staffToken = signAccessToken({ userId: 12, roleId: ROLE_ID.STAFF });

    // -------------------------------------------------------------
    // 1. Authentication Security
    // -------------------------------------------------------------
    console.log('--- 1. Authentication Security ---');
    const unauthRes = await request('/api/contact-persons');
    assert(
      unauthRes.status === 401 && unauthRes.body?.error?.code === 'UNAUTHENTICATED',
      'Unauthenticated request rejected with 401 UNAUTHENTICATED'
    );

    const invalidTokenRes = await request('/api/contact-persons', { token: 'invalid.token.here' });
    assert(
      invalidTokenRes.status === 401 && invalidTokenRes.body?.error?.code === 'UNAUTHENTICATED',
      'Invalid token request rejected with 401 UNAUTHENTICATED'
    );

    // -------------------------------------------------------------
    // 2. Directory Access for Admin & Staff
    // -------------------------------------------------------------
    console.log('\n--- 2. Directory Access for Admin & Staff ---');
    const adminRes = await request('/api/contact-persons', { token: adminToken });
    assert(
      adminRes.status === 200 && Array.isArray(adminRes.body?.data?.items),
      'Admin can retrieve contact persons list with 200 OK'
    );
    assert(
      adminRes.body?.data?.pagination?.total_items >= 3,
      `Directory returns all seeded contacts (found: ${adminRes.body?.data?.pagination?.total_items})`
    );

    const staffRes = await request('/api/contact-persons', { token: staffToken });
    assert(
      staffRes.status === 200 && Array.isArray(staffRes.body?.data?.items),
      'Staff can retrieve contact persons list with 200 OK'
    );

    // -------------------------------------------------------------
    // 3. Search Filtering
    // -------------------------------------------------------------
    console.log('\n--- 3. Search Filtering ---');
    const searchGambut = await request('/api/contact-persons?search=Gambut', { token: staffToken });
    assert(
      searchGambut.status === 200 &&
        searchGambut.body?.data?.items.length === 1 &&
        searchGambut.body?.data?.items[0]?.name.includes('Bambang'),
      'Search by keyword "Gambut" returns Bambang Sudarsono'
    );

    const searchSawit = await request('/api/contact-persons?search=Sawit', { token: staffToken });
    assert(
      searchSawit.status === 200 &&
        searchSawit.body?.data?.items.length === 1 &&
        searchSawit.body?.data?.items[0]?.name.includes('Siti Nurhaliza'),
      'Search by organization "Sawit" returns Dr. Siti Nurhaliza'
    );

    const searchEmpty = await request('/api/contact-persons?search=nonexistentkeyword123', { token: staffToken });
    assert(
      searchEmpty.status === 200 &&
        searchEmpty.body?.data?.items.length === 0 &&
        searchEmpty.body?.data?.pagination?.total_items === 0,
      'Search with non-matching query returns empty items list with 0 total_items'
    );

    // -------------------------------------------------------------
    // 4. Pagination
    // -------------------------------------------------------------
    console.log('\n--- 4. Pagination ---');
    const page1Res = await request('/api/contact-persons?page=1&limit=1', { token: staffToken });
    assert(
      page1Res.status === 200 &&
        page1Res.body?.data?.items.length === 1 &&
        page1Res.body?.data?.pagination?.page === 1 &&
        page1Res.body?.data?.pagination?.total_pages >= 3,
      'Pagination page 1 with limit 1 returns 1 item and multiple total_pages'
    );

    const page2Res = await request('/api/contact-persons?page=2&limit=1', { token: staffToken });
    assert(
      page2Res.status === 200 &&
        page2Res.body?.data?.items.length === 1 &&
        page2Res.body?.data?.items[0]?.contact_id !== page1Res.body?.data?.items[0]?.contact_id,
      'Pagination page 2 returns distinct next contact'
    );

    // -------------------------------------------------------------
    // 5. Contact Person Detail
    // -------------------------------------------------------------
    console.log('\n--- 5. Contact Person Detail ---');
    const detailOk = await request('/api/contact-persons/1', { token: staffToken });
    assert(
      detailOk.status === 200 && detailOk.body?.data?.contact_id === 1 && detailOk.body?.data?.name,
      'GET /api/contact-persons/1 returns contact details'
    );

    const detail404 = await request('/api/contact-persons/999999', { token: staffToken });
    assert(
      detail404.status === 404 && detail404.body?.error?.code === 'NOT_FOUND',
      'GET /api/contact-persons/999999 returns 404 NOT_FOUND'
    );

    // -------------------------------------------------------------
    // 6. Read-Only Verification (No Mutation Endpoints)
    // -------------------------------------------------------------
    console.log('\n--- 6. Read-Only Verification ---');
    const postRes = await request('/api/contact-persons', {
      method: 'POST',
      token: adminToken,
      headers: { 'Content-Type': 'application/json' },
    });
    assert(
      postRes.status === 404 || postRes.status === 405,
      `POST /api/contact-persons is NOT implemented (status ${postRes.status})`
    );

    const deleteRes = await request('/api/contact-persons/1', {
      method: 'DELETE',
      token: adminToken,
    });
    assert(
      deleteRes.status === 404 || deleteRes.status === 405,
      `DELETE /api/contact-persons/1 is NOT implemented (status ${deleteRes.status})`
    );
  } finally {
    if (server) server.close();
    await pool.end().catch(() => {});
  }

  console.log('\n===============================================================');
  console.log(`TEST SUMMARY: ${testsPassed} PASSED, ${testsFailed} FAILED`);
  console.log('===============================================================');

  process.exit(testsFailed === 0 ? 0 : 1);
}

run().catch(async (err) => {
  console.error('Fatal test error:', err);
  if (server) server.close();
  await pool.end().catch(() => {});
  process.exit(1);
});
