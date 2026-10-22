'use strict';

/**
 * scripts/test-modul-5b-step1.js
 * Automated integration test suite for Module 5B Step 1:
 * Reference Data API for Divisions and Roles (Read-Only).
 */

const http = require('http');
const app = require('../src/app');
const { signAccessToken } = require('../src/utils/tokens');
const { ROLE_ID } = require('../src/constants/roles');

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
  console.log('RUNNING MODULE 5B STEP 1: DIVISIONS & ROLES REFERENCE API TESTS');
  console.log('===============================================================\n');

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
    // Test Group 1: Authentication & Authorization Security
    // -------------------------------------------------------------
    console.log('--- Test Group 1: Auth & Role Guards ---');

    const unauthDiv = await request('/api/divisions');
    assert(unauthDiv.status === 401, 'Unauthenticated GET /api/divisions returns 401 UNAUTHENTICATED');

    const unauthRole = await request('/api/roles');
    assert(unauthRole.status === 401, 'Unauthenticated GET /api/roles returns 401 UNAUTHENTICATED');

    const staffDiv = await request('/api/divisions', { token: staffToken });
    assert(staffDiv.status === 403, 'Staff GET /api/divisions returns 403 FORBIDDEN');

    const staffRole = await request('/api/roles', { token: staffToken });
    assert(staffRole.status === 403, 'Staff GET /api/roles returns 403 FORBIDDEN');

    const adminDiv = await request('/api/divisions', { token: adminToken });
    assert(adminDiv.status === 200, 'Admin GET /api/divisions returns 200 OK');

    const adminRole = await request('/api/roles', { token: adminToken });
    assert(adminRole.status === 200, 'Admin GET /api/roles returns 200 OK');

    // -------------------------------------------------------------
    // Test Group 2: Read-Only Enforcement (No Mutations)
    // -------------------------------------------------------------
    console.log('\n--- Test Group 2: Read-Only Route Enforcement ---');

    const postDiv = await request('/api/divisions', {
      method: 'POST',
      token: adminToken,
      body: { division_name: 'Hacker Div' },
    });
    assert(postDiv.status === 404, 'POST /api/divisions returns 404 (Mutation not allowed)');

    const putDiv = await request('/api/divisions/1', {
      method: 'PUT',
      token: adminToken,
      body: { division_name: 'Hacker Div' },
    });
    assert(putDiv.status === 404, 'PUT /api/divisions/:id returns 404 (Mutation not allowed)');

    const delDiv = await request('/api/divisions/1', {
      method: 'DELETE',
      token: adminToken,
    });
    assert(delDiv.status === 404, 'DELETE /api/divisions/:id returns 404 (Mutation not allowed)');

    const postRole = await request('/api/roles', {
      method: 'POST',
      token: adminToken,
      body: { role_name: 'Hacker Role' },
    });
    assert(postRole.status === 404, 'POST /api/roles returns 404 (Mutation not allowed)');

    const putRole = await request('/api/roles/1', {
      method: 'PUT',
      token: adminToken,
      body: { role_name: 'Hacker Role' },
    });
    assert(putRole.status === 404, 'PUT /api/roles/:id returns 404 (Mutation not allowed)');

    const delRole = await request('/api/roles/1', {
      method: 'DELETE',
      token: adminToken,
    });
    assert(delRole.status === 404, 'DELETE /api/roles/:id returns 404 (Mutation not allowed)');

    // -------------------------------------------------------------
    // Test Group 3: Divisions Data Structure & Content
    // -------------------------------------------------------------
    console.log('\n--- Test Group 3: Divisions Data Content ---');

    assert(Array.isArray(adminDiv.body?.data), 'Divisions data is an array');
    assert(adminDiv.body?.data?.length === 10, 'Divisions returns all 10 seeded divisions');

    const div1 = adminDiv.body?.data?.find((d) => d.division_id === 1);
    assert(div1 && div1.division_name === 'Tim Hutan dan Iklim', 'Division 1 has correct name');
    assert(div1 && div1.section_id === 1, 'Division 1 linked to section 1');
    assert(div1 && div1.section_name === 'Hutan dan Iklim', 'Division 1 includes section_name from LEFT JOIN');

    const div5 = adminDiv.body?.data?.find((d) => d.division_id === 5);
    assert(div5 && div5.division_name === 'Keuangan', 'Division 5 is Keuangan');
    assert(div5 && div5.section_id === null, 'Non-program division 5 has null section_id');
    assert(div5 && div5.section_name === null, 'Non-program division 5 has null section_name');

    // -------------------------------------------------------------
    // Test Group 4: Roles Data Structure & Content
    // -------------------------------------------------------------
    console.log('\n--- Test Group 4: Roles Data Content ---');

    assert(Array.isArray(adminRole.body?.data), 'Roles data is an array');
    assert(adminRole.body?.data?.length === 2, 'Roles returns 2 system roles');

    const adminRoleObj = adminRole.body?.data?.find((r) => r.role_id === ROLE_ID.ADMIN);
    assert(adminRoleObj && adminRoleObj.role_name === 'Admin', 'Role 1 is Admin');
    assert(adminRoleObj && adminRoleObj.description !== undefined, 'Role includes description');

    const staffRoleObj = adminRole.body?.data?.find((r) => r.role_id === ROLE_ID.STAFF);
    assert(staffRoleObj && staffRoleObj.role_name === 'Staff', 'Role 2 is Staff');

    // -------------------------------------------------------------
    // Test Group 5: Single ID Endpoint & Validation
    // -------------------------------------------------------------
    console.log('\n--- Test Group 5: Single ID Endpoints & Validation ---');

    const singleDiv = await request('/api/divisions/1', { token: adminToken });
    assert(singleDiv.status === 200, 'GET /api/divisions/1 returns 200 OK');
    assert(singleDiv.body?.data?.division_name === 'Tim Hutan dan Iklim', 'Single division data matches');

    const notFoundDiv = await request('/api/divisions/999999', { token: adminToken });
    assert(notFoundDiv.status === 404, 'GET /api/divisions/999999 returns 404 NOT_FOUND');

    const invalidDivId = await request('/api/divisions/abc', { token: adminToken });
    assert(invalidDivId.status === 400, 'GET /api/divisions/abc returns 400 VALIDATION_ERROR');

    const singleRole = await request('/api/roles/1', { token: adminToken });
    assert(singleRole.status === 200, 'GET /api/roles/1 returns 200 OK');
    assert(singleRole.body?.data?.role_name === 'Admin', 'Single role data matches');

    const notFoundRole = await request('/api/roles/999999', { token: adminToken });
    assert(notFoundRole.status === 404, 'GET /api/roles/999999 returns 404 NOT_FOUND');

    const invalidRoleId = await request('/api/roles/abc', { token: adminToken });
    assert(invalidRoleId.status === 400, 'GET /api/roles/abc returns 400 VALIDATION_ERROR');

    // -------------------------------------------------------------
    // Test Group 6: Module 5A Non-Regression Verification
    // -------------------------------------------------------------
    console.log('\n--- Test Group 6: Module 5A Non-Regression ---');

    const catRes = await request('/api/categories', { token: adminToken });
    assert(catRes.status === 200, 'Module 5A GET /api/categories remains 200 OK');

    const tagRes = await request('/api/tags', { token: adminToken });
    assert(tagRes.status === 200, 'Module 5A GET /api/tags remains 200 OK');
  } finally {
    if (server) {
      server.close();
    }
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

run().catch((err) => {
  console.error('Fatal test error:', err);
  if (server) server.close();
  process.exit(1);
});
