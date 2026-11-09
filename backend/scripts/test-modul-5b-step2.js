'use strict';

/**
 * scripts/test-modul-5b-step2.js
 * Automated integration test suite for Module 5B Step 2:
 * User Management Backend (CRUD, Auth & Role Guards, Self-Protection, Session Invalidation).
 */

// Force test environment mode before any module loading
process.env.NODE_ENV = 'test';

const http = require('http');
const bcrypt = require('bcryptjs');
const app = require('../src/app');
const pool = require('../src/db/pool');
const userRepository = require('../src/repositories/user.repository');
const sessionRepository = require('../src/repositories/session.repository');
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
  console.log('RUNNING MODULE 5B STEP 2: USER MANAGEMENT BACKEND INTEGRATION TESTS');
  console.log('===============================================================\n');

  // 0. Preflight safety guard: enforce test isolation before any server or DB access
  await assertTestDatabaseIsolated(pool);

  // Start test server on random port
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      console.log(`Test server running at ${baseUrl}\n`);
      resolve();
    });
  });

  let createdTestUserId = null;
  const testEmail = 'test_modul5b_step2_user@madani.org';

  try {
    const superAdminToken = signAccessToken({ userId: 1, roleId: ROLE_ID.SUPER_ADMIN });
    const adminToken = signAccessToken({ userId: 11, roleId: ROLE_ID.ADMIN });
    const staffToken = signAccessToken({ userId: 12, roleId: ROLE_ID.STAFF });

    // Clean up any stale test user beforehand
    const staleUser = await userRepository.findByEmail(testEmail);
    if (staleUser) {
      await sessionRepository.deleteAllSessionsByUserId(staleUser.user_id);
      await userRepository.deleteById(staleUser.user_id);
    }

    // -------------------------------------------------------------
    // Test Group 1: Authentication & Authorization Security
    // -------------------------------------------------------------
    console.log('--- Test Group 1: Auth & Role Guards ---');

    const unauthGet = await request('/api/users');
    assert(unauthGet.status === 401, 'Unauthenticated GET /api/users returns 401');

    const staffGet = await request('/api/users', { token: staffToken });
    assert(staffGet.status === 403, 'Staff GET /api/users returns 403 FORBIDDEN');

    const adminGet = await request('/api/users', { token: adminToken });
    assert(adminGet.status === 403, 'Admin GET /api/users returns 403 FORBIDDEN (Super Admin only)');

    const unauthPost = await request('/api/users', {
      method: 'POST',
      body: { full_name: 'Test', email: testEmail, division_id: 1, role_id: 2, password: 'password123' },
    });
    assert(unauthPost.status === 401, 'Unauthenticated POST /api/users returns 401');

    const staffPost = await request('/api/users', {
      method: 'POST',
      token: staffToken,
      body: { full_name: 'Test', email: testEmail, division_id: 1, role_id: 2, password: 'password123' },
    });
    assert(staffPost.status === 403, 'Staff POST /api/users returns 403 FORBIDDEN');

    const adminPost = await request('/api/users', {
      method: 'POST',
      token: adminToken,
      body: { full_name: 'Test', email: testEmail, division_id: 1, role_id: 2, password: 'password123' },
    });
    assert(adminPost.status === 403, 'Admin POST /api/users returns 403 FORBIDDEN (Super Admin only)');

    const unauthPut = await request('/api/users/1', {
      method: 'PUT',
      body: { full_name: 'Test', division_id: 1, role_id: 1 },
    });
    assert(unauthPut.status === 401, 'Unauthenticated PUT /api/users/:id returns 401');

    const staffPut = await request('/api/users/1', {
      method: 'PUT',
      token: staffToken,
      body: { full_name: 'Test', division_id: 1, role_id: 1 },
    });
    assert(staffPut.status === 403, 'Staff PUT /api/users/:id returns 403 FORBIDDEN');

    const adminPut = await request('/api/users/1', {
      method: 'PUT',
      token: adminToken,
      body: { full_name: 'Test', division_id: 1, role_id: 1 },
    });
    assert(adminPut.status === 403, 'Admin PUT /api/users/:id returns 403 FORBIDDEN (Super Admin only)');

    const unauthStatus = await request('/api/users/1/status', {
      method: 'PATCH',
      body: { is_active: false },
    });
    assert(unauthStatus.status === 401, 'Unauthenticated PATCH /api/users/:id/status returns 401');

    const staffStatus = await request('/api/users/1/status', {
      method: 'PATCH',
      token: staffToken,
      body: { is_active: false },
    });
    assert(staffStatus.status === 403, 'Staff PATCH /api/users/:id/status returns 403 FORBIDDEN');

    const adminStatus = await request('/api/users/1/status', {
      method: 'PATCH',
      token: adminToken,
      body: { is_active: false },
    });
    assert(adminStatus.status === 403, 'Admin PATCH /api/users/:id/status returns 403 FORBIDDEN (Super Admin only)');

    const unauthReset = await request('/api/users/1/reset-password', {
      method: 'POST',
      body: { new_password: 'newpassword123' },
    });
    assert(unauthReset.status === 401, 'Unauthenticated POST /api/users/:id/reset-password returns 401');

    const staffReset = await request('/api/users/1/reset-password', {
      method: 'POST',
      token: staffToken,
      body: { new_password: 'newpassword123' },
    });
    assert(staffReset.status === 403, 'Staff POST /api/users/:id/reset-password returns 403 FORBIDDEN');

    const adminReset = await request('/api/users/1/reset-password', {
      method: 'POST',
      token: adminToken,
      body: { new_password: 'newpassword123' },
    });
    assert(adminReset.status === 403, 'Admin POST /api/users/:id/reset-password returns 403 FORBIDDEN (Super Admin only)');

    // -------------------------------------------------------------
    // Test Group 2: User List and Detail Queries
    // -------------------------------------------------------------
    console.log('\n--- Test Group 2: User List and Details ---');

    const listRes = await request('/api/users', { token: superAdminToken });
    assert(listRes.status === 200, 'Super Admin GET /api/users returns 200 OK');
    assert(Array.isArray(listRes.body?.data), 'Response data is an array of users');
    assert(listRes.body.data.length >= 1, 'Contains registered users');

    const firstUser = listRes.body.data[0];
    assert(typeof firstUser.user_id === 'number', 'User has user_id');
    assert(typeof firstUser.full_name === 'string', 'User has full_name');
    assert(typeof firstUser.email === 'string', 'User has email');
    assert(typeof firstUser.is_active === 'boolean', 'User has boolean is_active');
    assert(typeof firstUser.division_name === 'string', 'User has division_name');
    assert(typeof firstUser.role_name === 'string', 'User has role_name');
    assert(typeof firstUser.document_count === 'number', 'User has calculated document_count');
    assert(firstUser.hashed_password === undefined, 'hashed_password is NEVER returned in user list');

    const detailRes = await request('/api/users/1', { token: superAdminToken });
    assert(detailRes.status === 200, 'Super Admin GET /api/users/1 returns 200 OK');
    assert(detailRes.body.data.user_id === 1, 'Detail user_id matches');
    assert(detailRes.body.data.hashed_password === undefined, 'hashed_password is NEVER returned in user detail');

    const notFoundRes = await request('/api/users/999999', { token: superAdminToken });
    assert(notFoundRes.status === 404, 'GET /api/users/999999 returns 404 NOT_FOUND');

    const invalidIdRes = await request('/api/users/abc', { token: superAdminToken });
    assert(invalidIdRes.status === 400, 'GET /api/users/abc returns 400 VALIDATION_ERROR');

    // -------------------------------------------------------------
    // Test Group 3: User Creation & Validation
    // -------------------------------------------------------------
    console.log('\n--- Test Group 3: User Creation & Validation ---');

    // Validation checks
    const badNameRes = await request('/api/users', {
      method: 'POST',
      token: superAdminToken,
      body: { full_name: 'A', email: testEmail, division_id: 1, role_id: 2, password: 'Password123!' },
    });
    assert(badNameRes.status === 400, 'POST /api/users with name < 2 chars rejected with 400');

    const badEmailRes = await request('/api/users', {
      method: 'POST',
      token: superAdminToken,
      body: { full_name: 'Test User', email: 'invalid-email', division_id: 1, role_id: 2, password: 'Password123!' },
    });
    assert(badEmailRes.status === 400, 'POST /api/users with invalid email rejected with 400');

    const shortPassRes = await request('/api/users', {
      method: 'POST',
      token: superAdminToken,
      body: { full_name: 'Test User', email: testEmail, division_id: 1, role_id: 2, password: 'short' },
    });
    assert(shortPassRes.status === 400, 'POST /api/users with password < 8 chars rejected with 400');

    const badDivRes = await request('/api/users', {
      method: 'POST',
      token: superAdminToken,
      body: { full_name: 'Test User', email: testEmail, division_id: 9999, role_id: 2, password: 'Password123!' },
    });
    assert(badDivRes.status === 400, 'POST /api/users with non-existent division rejected with 400');

    const badRoleRes = await request('/api/users', {
      method: 'POST',
      token: superAdminToken,
      body: { full_name: 'Test User', email: testEmail, division_id: 1, role_id: 99, password: 'Password123!' },
    });
    assert(badRoleRes.status === 400, 'POST /api/users with non-existent role rejected with 400');

    // Valid user creation
    const createRes = await request('/api/users', {
      method: 'POST',
      token: superAdminToken,
      body: {
        full_name: 'Test Modul 5B User',
        email: testEmail,
        division_id: 1,
        role_id: 2,
        password: 'InitialPassword123!',
      },
    });
    assert(createRes.status === 201, 'POST /api/users with valid payload creates user (201)');
    assert(createRes.body?.data?.user_id > 0, 'Created user has user_id');
    assert(createRes.body.data.hashed_password === undefined, 'hashed_password NOT present in create response');
    assert(createRes.body.data.email === testEmail, 'Created user email matches input');
    assert(createRes.body.data.role_name === 'Staff', 'Created user role is Staff');
    assert(createRes.body.data.is_active === true, 'Created user is_active is true');

    createdTestUserId = createRes.body.data.user_id;

    // Database verification for bcrypt hash
    const dbUser = await userRepository.findByEmail(testEmail);
    assert(dbUser !== null, 'User row exists in database');
    assert(
      typeof dbUser.hashed_password === 'string' && dbUser.hashed_password.startsWith('$2'),
      'User password in DB is valid bcrypt hash'
    );
    const passMatches = await bcrypt.compare('InitialPassword123!', dbUser.hashed_password);
    assert(passMatches === true, 'Bcrypt hash in DB matches plain initial password');

    // Duplicate email check
    const dupRes = await request('/api/users', {
      method: 'POST',
      token: superAdminToken,
      body: {
        full_name: 'Duplicate Test',
        email: testEmail,
        division_id: 1,
        role_id: 2,
        password: 'Password123!',
      },
    });
    assert(dupRes.status === 400, 'POST /api/users with duplicate email returns 400');
    assert(dupRes.body?.error?.code === 'VALIDATION_ERROR', 'Duplicate email returns VALIDATION_ERROR');

    // -------------------------------------------------------------
    // Test Group 4: User Profile Update & Self-Protection
    // -------------------------------------------------------------
    console.log('\n--- Test Group 4: Edit User & Self-Protection ---');

    const updateRes = await request(`/api/users/${createdTestUserId}`, {
      method: 'PUT',
      token: superAdminToken,
      body: {
        full_name: 'Test Modul 5B User (Updated)',
        division_id: 2,
        role_id: 2,
      },
    });
    assert(updateRes.status === 200, 'PUT /api/users/:id updates user (200)');
    assert(updateRes.body.data.full_name === 'Test Modul 5B User (Updated)', 'Full name updated');
    assert(updateRes.body.data.division_id === 2, 'Division updated');
    assert(updateRes.body.data.hashed_password === undefined, 'hashed_password NOT present in update response');

    // Super Admin self-protection: cannot demote self
    const demoteSelfRes = await request('/api/users/1', {
      method: 'PUT',
      token: superAdminToken,
      body: {
        full_name: 'Administrator',
        division_id: 1,
        role_id: ROLE_ID.STAFF, // Trying to demote self
      },
    });
    assert(demoteSelfRes.status === 403, 'Super Admin cannot demote own role (returns 403 FORBIDDEN)');
    const adminCheck = await userRepository.findById(1);
    assert(adminCheck.role_id === ROLE_ID.SUPER_ADMIN, 'Super Admin role preserved in database');

    // -------------------------------------------------------------
    // Test Group 5: Account Status (Activation/Deactivation) & Session Invalidation
    // -------------------------------------------------------------
    console.log('\n--- Test Group 5: Account Status & Session Invalidation ---');

    // Self-protection: Super Admin cannot deactivate own account
    const deactivateSelfRes = await request('/api/users/1/status', {
      method: 'PATCH',
      token: superAdminToken,
      body: { is_active: false },
    });
    assert(deactivateSelfRes.status === 403, 'Super Admin cannot deactivate own account (returns 403 FORBIDDEN)');

    // Create active session for test user to verify invalidation
    await sessionRepository.createSession({
      userId: createdTestUserId,
      tokenHash: 'dummy_token_hash_for_test_modul5b_step2',
      expiresAt: new Date(Date.now() + 86400000),
      userAgent: 'TestBrowser/1.0',
    });
    const preSession = await sessionRepository.findActiveSessionByHash('dummy_token_hash_for_test_modul5b_step2');
    assert(preSession !== null, 'Active session created for test user');

    // Deactivate test user
    const deactivateRes = await request(`/api/users/${createdTestUserId}/status`, {
      method: 'PATCH',
      token: superAdminToken,
      body: { is_active: false },
    });
    assert(deactivateRes.status === 200, 'PATCH /api/users/:id/status deactivates account (200)');
    assert(deactivateRes.body.data.is_active === false, 'User is_active is now false');

    // Check sessions deleted
    const postSession = await sessionRepository.findActiveSessionByHash('dummy_token_hash_for_test_modul5b_step2');
    assert(postSession === null, 'Target user sessions were completely deleted upon deactivation');

    // Attempt login with deactivated user
    const loginInactiveRes = await request('/api/auth/login', {
      method: 'POST',
      body: {
        email: testEmail,
        password: 'InitialPassword123!',
      },
    });
    assert(loginInactiveRes.status === 403, 'Inactive account cannot login (returns 403)');
    assert(loginInactiveRes.body?.error?.code === 'ACCOUNT_INACTIVE', 'Error code is ACCOUNT_INACTIVE');

    // Reactivate test user
    const reactivateRes = await request(`/api/users/${createdTestUserId}/status`, {
      method: 'PATCH',
      token: superAdminToken,
      body: { is_active: true },
    });
    assert(reactivateRes.status === 200, 'PATCH /api/users/:id/status reactivates account (200)');
    assert(reactivateRes.body.data.is_active === true, 'User is_active is now true');

    // Verify reactivated user can login
    const loginReactivatedRes = await request('/api/auth/login', {
      method: 'POST',
      body: {
        email: testEmail,
        password: 'InitialPassword123!',
      },
    });
    assert(loginReactivatedRes.status === 200, 'Reactivated user can successfully login (200)');

    // -------------------------------------------------------------
    // Test Group 6: Password Reset by Admin
    // -------------------------------------------------------------
    console.log('\n--- Test Group 6: Password Reset by Admin ---');

    const badResetRes = await request(`/api/users/${createdTestUserId}/reset-password`, {
      method: 'POST',
      token: superAdminToken,
      body: { new_password: 'short' },
    });
    assert(badResetRes.status === 400, 'Reset password < 8 chars rejected with 400');

    const resetRes = await request(`/api/users/${createdTestUserId}/reset-password`, {
      method: 'POST',
      token: superAdminToken,
      body: { new_password: 'BrandNewSecretPass456!' },
    });
    assert(resetRes.status === 200, 'POST /api/users/:id/reset-password succeeds (200)');
    assert(resetRes.body?.data?.user?.hashed_password === undefined, 'hashed_password NOT present in reset response');

    // Check DB password updated with bcrypt hash
    const updatedDbUser = await userRepository.findByEmail(testEmail);
    const newPassMatches = await bcrypt.compare('BrandNewSecretPass456!', updatedDbUser.hashed_password);
    assert(newPassMatches === true, 'Password in DB updated with new hashed password');

    // Old password should fail
    const oldLoginRes = await request('/api/auth/login', {
      method: 'POST',
      body: { email: testEmail, password: 'InitialPassword123!' },
    });
    assert(oldLoginRes.status === 401, 'Old password rejected on login (401)');

    // New password should succeed
    const newLoginRes = await request('/api/auth/login', {
      method: 'POST',
      body: { email: testEmail, password: 'BrandNewSecretPass456!' },
    });
    assert(newLoginRes.status === 200, 'New password succeeds on login (200)');

    // -------------------------------------------------------------
    // Test Group 7: Step 1 & Module 5A Non-Regression
    // -------------------------------------------------------------
    console.log('\n--- Test Group 7: Reference Data & Module 5A Non-Regression ---');

    const divRes = await request('/api/divisions', { token: superAdminToken });
    assert(divRes.status === 200, 'GET /api/divisions remains 200 OK');

    const rolesRes = await request('/api/roles', { token: superAdminToken });
    assert(rolesRes.status === 200, 'GET /api/roles remains 200 OK');

    const catRes = await request('/api/categories', { token: superAdminToken });
    assert(catRes.status === 200, 'Module 5A GET /api/categories remains 200 OK');

    const tagRes = await request('/api/tags', { token: superAdminToken });
    assert(tagRes.status === 200, 'Module 5A GET /api/tags remains 200 OK');
  } finally {
    // Clean up test user
    if (createdTestUserId) {
      await sessionRepository.deleteAllSessionsByUserId(createdTestUserId);
      await userRepository.deleteById(createdTestUserId);
      console.log(`\nCleaned up test user (ID: ${createdTestUserId}, Email: ${testEmail})`);
    }

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await pool.end().catch(() => {});
  }

  console.log('\n===============================================================');
  console.log(`TEST SUMMARY: ${testsPassed} passed, ${testsFailed} failed`);
  console.log('===============================================================\n');

  if (testsFailed > 0) {
    process.exit(1);
  }
}

run()
  .then(() => {
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('Test execution error:', err);
    await pool.end().catch(() => {});
    process.exit(1);
  });
