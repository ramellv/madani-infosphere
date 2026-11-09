'use strict';

/**
 * scripts/test-last-super-admin.js
 * Automated Integration Test Suite for Last Active Super Admin Protection (Tahap 5C.2B).
 *
 * Scenarios Tested:
 * - TC-SA-01: Super Admin A demotes Super Admin B
 *             (Operation succeeds, B becomes Admin, sessions revoked, A remains active Super Admin)
 * - TC-SA-02: Last Super Admin cannot demote itself
 *             (Self-demotion rejected with 403 FORBIDDEN, role preserved in DB)
 * - TC-SA-03: Last Super Admin cannot deactivate itself
 *             (Self-deactivation rejected with 403 FORBIDDEN, account remains active in DB)
 * - TC-SA-04: Concurrent opposing demotion requests
 *             (A demotes B while B demotes A concurrently; transaction and row-locking ensure
 *              at most one operation succeeds, live actor re-verification rejects the other,
 *              no deadlocks occur, and exactly one Super Admin remains active)
 * - TC-SA-05: Concurrent opposing deactivation requests
 *             (A deactivates B while B deactivates A concurrently; transaction and row-locking ensure
 *              at most one operation succeeds, live actor re-verification rejects the other,
 *              no deadlocks occur, and exactly one Super Admin remains active)
 * - TC-SA-06: Unrelated user changes remain functional
 *             (Promoting, demoting, deactivating, and reactivating a non-Super Admin user
 *              succeeds smoothly without false-positive blocking from Super Admin protections)
 *
 * Safety & Isolation:
 * - NODE_ENV=test and APP_ENV=test enforced before module loading.
 * - assertTestDatabaseIsolated(pool) guarantees target is strictly madani_infosphere_revision2_test.
 * - Dedicated fixture accounts with prefix "test_last_super_admin_" used with full teardown.
 */

// Enforce test environment mode before any module loading
process.env.NODE_ENV = 'test';
process.env.APP_ENV = 'test';

const http = require('http');
const bcrypt = require('bcryptjs');

const env = require('../src/config/env');
const pool = require('../src/db/pool');
const app = require('../src/app');
const userRepository = require('../src/repositories/user.repository');
const sessionRepository = require('../src/repositories/session.repository');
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

/**
 * Parses Set-Cookie response headers into a structured object map.
 *
 * @param {Response} res
 * @returns {Record<string, { value: string, attributes: Record<string, string|boolean>, raw: string }>}
 */
function parseSetCookies(res) {
  let cookieHeaders = [];
  if (typeof res.headers.getSetCookie === 'function') {
    cookieHeaders = res.headers.getSetCookie();
  } else {
    const raw = res.headers.get('set-cookie');
    if (raw) cookieHeaders = [raw];
  }

  const result = {};
  for (const str of cookieHeaders) {
    const parts = str.split(';');
    const firstPart = parts[0].trim();
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx !== -1) {
      const name = firstPart.slice(0, eqIdx).trim();
      const value = firstPart.slice(eqIdx + 1).trim();
      const attributes = {};
      for (let i = 1; i < parts.length; i++) {
        const attrPart = parts[i].trim();
        const attrEq = attrPart.indexOf('=');
        if (attrEq !== -1) {
          attributes[attrPart.slice(0, attrEq).toLowerCase()] = attrPart.slice(attrEq + 1);
        } else {
          attributes[attrPart.toLowerCase()] = true;
        }
      }
      result[name] = { value, attributes, raw: str };
    }
  }
  return result;
}

/**
 * Sends HTTP request to the running test server.
 *
 * @param {string} path
 * @param {object} [options]
 * @returns {Promise<{ status: number, body: any, headers: Headers, setCookies: Record<string, any> }>}
 */
async function apiRequest(path, options = {}) {
  const url = `${baseUrl}${path}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  if (options.cookies) {
    headers['Cookie'] = typeof options.cookies === 'string'
      ? options.cookies
      : Object.entries(options.cookies).map(([k, v]) => `${k}=${v}`).join('; ');
  }

  const fetchOptions = {
    method: options.method || 'GET',
    headers,
  };
  if (options.body) {
    fetchOptions.body = JSON.stringify(options.body);
  }

  const res = await fetch(url, fetchOptions);
  let body;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  const setCookies = parseSetCookies(res);
  return {
    status: res.status,
    body,
    headers: res.headers,
    setCookies,
  };
}

/**
 * Helper to perform login and obtain fresh JWT access token.
 *
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{ token: string, refreshToken: string, userId: number }>}
 */
async function loginAs(email, password) {
  const res = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  if (res.status !== 200) {
    throw new Error(`Login failed for ${email} (status ${res.status}): ${JSON.stringify(res.body)}`);
  }
  const token = res.setCookies['access_token']?.value;
  const refreshToken = res.setCookies['refresh_token']?.value;
  return {
    token,
    refreshToken,
    userId: res.body?.data?.user?.user_id,
  };
}

async function run() {
  console.log('===============================================================');
  console.log('MADANI INFOSPHERE — LAST ACTIVE SUPER ADMIN PROTECTION TEST SUITE');
  console.log('===============================================================\n');

  // 0. Preflight Safety Check: Enforce strictly isolated database
  console.log('--- Step 0: Database Safety Guard Preflight ---');
  await assertTestDatabaseIsolated(pool);
  console.log('  [PASS] Verified test database is isolated.\n');

  // Start HTTP server on dynamic port
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      console.log(`Test server running at ${baseUrl}\n`);
      resolve();
    });
  });

  const FIXTURE_PASSWORD = 'LastSaTestPassword123!';
  const SA_A_EMAIL = 'test_last_super_admin_a@madani.org';
  const SA_B_EMAIL = 'test_last_super_admin_b@madani.org';
  const STAFF_C_EMAIL = 'test_last_super_admin_c@madani.org';

  let userAId = null;
  let userBId = null;
  let userCId = null;

  try {
    // -------------------------------------------------------------
    // Setup Test Fixtures
    // -------------------------------------------------------------
    console.log('--- Setting Up Test Fixtures ---');
    const hashedPassword = await bcrypt.hash(FIXTURE_PASSWORD, 10);

    // Clean up any stale fixture users beforehand
    for (const email of [SA_A_EMAIL, SA_B_EMAIL, STAFF_C_EMAIL]) {
      const stale = await userRepository.findByEmail(email);
      if (stale) {
        await sessionRepository.deleteAllSessionsByUserId(stale.user_id);
        await userRepository.deleteById(stale.user_id);
      }
    }

    userAId = await userRepository.create({
      full_name: 'Test Super Admin A',
      email: SA_A_EMAIL,
      division_id: 1,
      role_id: ROLE_ID.SUPER_ADMIN,
      hashed_password: hashedPassword,
      is_active: 1,
    });

    userBId = await userRepository.create({
      full_name: 'Test Super Admin B',
      email: SA_B_EMAIL,
      division_id: 1,
      role_id: ROLE_ID.SUPER_ADMIN,
      hashed_password: hashedPassword,
      is_active: 1,
    });

    userCId = await userRepository.create({
      full_name: 'Test Staff User C',
      email: STAFF_C_EMAIL,
      division_id: 1,
      role_id: ROLE_ID.STAFF,
      hashed_password: hashedPassword,
      is_active: 1,
    });

    console.log(`  [FIXTURE] Created Super Admin A (ID: ${userAId}, Email: ${SA_A_EMAIL})`);
    console.log(`  [FIXTURE] Created Super Admin B (ID: ${userBId}, Email: ${SA_B_EMAIL})`);
    console.log(`  [FIXTURE] Created Staff User C (ID: ${userCId}, Email: ${STAFF_C_EMAIL})\n`);

    // =============================================================
    // SCENARIO 1: TC-SA-01 — Super Admin A demotes Super Admin B
    // =============================================================
    console.log('--- TC-SA-01: Super Admin A demotes Super Admin B ---');

    // Both A and B log in
    const authA1 = await loginAs(SA_A_EMAIL, FIXTURE_PASSWORD);
    const authB1 = await loginAs(SA_B_EMAIL, FIXTURE_PASSWORD);

    // Verify both are active Super Admins before mutation
    const [preCheckB1] = await pool.query('SELECT role_id, is_active FROM users WHERE user_id = ?', [userBId]);
    assert(
      preCheckB1[0]?.role_id === ROLE_ID.SUPER_ADMIN && Number(preCheckB1[0]?.is_active) === 1,
      'TC-SA-01: User B is active Super Admin before demotion'
    );

    // A demotes B to Admin (role_id: 1)
    const demoteRes1 = await apiRequest(`/api/users/${userBId}`, {
      method: 'PUT',
      token: authA1.token,
      body: {
        full_name: 'Test Super Admin B (Demoted)',
        division_id: 1,
        role_id: ROLE_ID.ADMIN,
      },
    });

    assert(demoteRes1.status === 200, 'TC-SA-01: Demoting Super Admin B to Admin returns 200 OK');
    assert(demoteRes1.body?.data?.role_id === ROLE_ID.ADMIN, 'TC-SA-01: Response reflects new Admin role (role_id: 1)');

    // Verify database state
    const [postCheckB1] = await pool.query('SELECT role_id, is_active FROM users WHERE user_id = ?', [userBId]);
    const [postCheckA1] = await pool.query('SELECT role_id, is_active FROM users WHERE user_id = ?', [userAId]);
    assert(postCheckB1[0]?.role_id === ROLE_ID.ADMIN, 'TC-SA-01: Database confirms User B role changed to Admin');
    assert(postCheckA1[0]?.role_id === ROLE_ID.SUPER_ADMIN, 'TC-SA-01: Database confirms User A remains Super Admin');

    // Verify B's sessions were revoked upon role change
    const [b1Sessions] = await pool.query('SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ?', [userBId]);
    assert(b1Sessions[0]?.cnt === 0, 'TC-SA-01: Target user B sessions were atomically revoked in DB');

    // Calling Kelola Sistem with B's old token fails
    const bStaleCall = await apiRequest('/api/users', { token: authB1.token });
    assert(
      bStaleCall.status === 401 || bStaleCall.status === 403,
      'TC-SA-01: Demoted user B old session token is rejected from Kelola Sistem'
    );

    // =============================================================
    // SCENARIO 2: TC-SA-02 — Last Super Admin cannot demote itself
    // =============================================================
    console.log('\n--- TC-SA-02: Last Super Admin cannot demote itself ---');

    // A attempts self-demotion to Admin
    const selfDemoteRes = await apiRequest(`/api/users/${userAId}`, {
      method: 'PUT',
      token: authA1.token,
      body: {
        full_name: 'Test Super Admin A (Self Demote)',
        division_id: 1,
        role_id: ROLE_ID.ADMIN,
      },
    });

    assert(selfDemoteRes.status === 403, 'TC-SA-02: Self-demotion request is rejected with 403 FORBIDDEN');
    assert(selfDemoteRes.body?.error?.code === 'FORBIDDEN', 'TC-SA-02: Error code is FORBIDDEN');
    assert(
      typeof selfDemoteRes.body?.error?.message === 'string' &&
        selfDemoteRes.body?.error?.message.includes('tidak dapat menurunkan peran'),
      'TC-SA-02: Error message explicitly rejects self-demotion'
    );

    // Verify database state: A remains Super Admin
    const [postCheckA2] = await pool.query('SELECT role_id, is_active FROM users WHERE user_id = ?', [userAId]);
    assert(postCheckA2[0]?.role_id === ROLE_ID.SUPER_ADMIN, 'TC-SA-02: User A role remains Super Admin in DB');

    // =============================================================
    // SCENARIO 3: TC-SA-03 — Last Super Admin cannot deactivate itself
    // =============================================================
    console.log('\n--- TC-SA-03: Last Super Admin cannot deactivate itself ---');

    // A attempts self-deactivation
    const selfDeactivateRes = await apiRequest(`/api/users/${userAId}/status`, {
      method: 'PATCH',
      token: authA1.token,
      body: { is_active: false },
    });

    assert(selfDeactivateRes.status === 403, 'TC-SA-03: Self-deactivation request is rejected with 403 FORBIDDEN');
    assert(selfDeactivateRes.body?.error?.code === 'FORBIDDEN', 'TC-SA-03: Error code is FORBIDDEN');
    assert(
      typeof selfDeactivateRes.body?.error?.message === 'string' &&
        selfDeactivateRes.body?.error?.message.includes('tidak dapat menonaktifkan akun sendiri'),
      'TC-SA-03: Error message explicitly rejects self-deactivation'
    );

    // Verify database state: A remains active
    const [postCheckA3] = await pool.query('SELECT is_active FROM users WHERE user_id = ?', [userAId]);
    assert(Number(postCheckA3[0]?.is_active) === 1, 'TC-SA-03: User A remains active (is_active = 1) in DB');

    // =============================================================
    // SCENARIO 4: TC-SA-04 — Concurrent opposing demotion requests
    // =============================================================
    console.log('\n--- TC-SA-04: Concurrent opposing demotion requests ---');

    // Restore B to active Super Admin for concurrency test
    await pool.query(
      'UPDATE users SET role_id = ?, is_active = 1 WHERE user_id = ?',
      [ROLE_ID.SUPER_ADMIN, userBId]
    );

    // Fresh logins for both A and B to obtain active valid tokens
    const authA4 = await loginAs(SA_A_EMAIL, FIXTURE_PASSWORD);
    const authB4 = await loginAs(SA_B_EMAIL, FIXTURE_PASSWORD);

    // Verify both are active Super Admins before concurrent firing
    const [preBoth4] = await pool.query(
      'SELECT user_id, role_id, is_active FROM users WHERE user_id IN (?, ?)',
      [userAId, userBId]
    );
    assert(
      preBoth4.length === 2 && preBoth4.every((u) => u.role_id === ROLE_ID.SUPER_ADMIN && u.is_active === 1),
      'TC-SA-04: Both A and B are active Super Admins before concurrent demotion firing'
    );

    // Fire truly concurrent opposing demotion requests:
    // Request 1: A demotes B
    // Request 2: B demotes A
    const [resAtoB, resBtoA] = await Promise.all([
      apiRequest(`/api/users/${userBId}`, {
        method: 'PUT',
        token: authA4.token,
        body: {
          full_name: 'Test Super Admin B',
          division_id: 1,
          role_id: ROLE_ID.ADMIN,
        },
      }),
      apiRequest(`/api/users/${userAId}`, {
        method: 'PUT',
        token: authB4.token,
        body: {
          full_name: 'Test Super Admin A',
          division_id: 1,
          role_id: ROLE_ID.ADMIN,
        },
      }),
    ]);

    // Transaction serialization & row-locking must allow AT MOST ONE operation to succeed
    const successCount4 = (resAtoB.status === 200 ? 1 : 0) + (resBtoA.status === 200 ? 1 : 0);
    const rejectedCount4 =
      ([401, 403].includes(resAtoB.status) ? 1 : 0) + ([401, 403].includes(resBtoA.status) ? 1 : 0);

    assert(successCount4 === 1, 'TC-SA-04: Exactly one demotion request succeeded with 200 OK');
    assert(rejectedCount4 === 1, 'TC-SA-04: Opposing demotion request was rejected (401/403)');
    assert(
      resAtoB.status !== 500 && resBtoA.status !== 500,
      'TC-SA-04: No server crashes or 500 Internal Server Errors occurred under concurrency'
    );

    // Inspect database: Exactly one remains Super Admin (role_id: 3), the other is Admin (role_id: 1)
    const [postBoth4] = await pool.query(
      'SELECT user_id, role_id, is_active FROM users WHERE user_id IN (?, ?)',
      [userAId, userBId]
    );
    const saCountAfter4 = postBoth4.filter((u) => u.role_id === ROLE_ID.SUPER_ADMIN && u.is_active === 1).length;
    const adminCountAfter4 = postBoth4.filter((u) => u.role_id === ROLE_ID.ADMIN && u.is_active === 1).length;

    assert(saCountAfter4 === 1, 'TC-SA-04: Exactly one Super Admin remains active between A and B in database');
    assert(adminCountAfter4 === 1, 'TC-SA-04: Exactly one user was demoted to Admin in database');

    // =============================================================
    // SCENARIO 5: TC-SA-05 — Concurrent opposing deactivation requests
    // =============================================================
    console.log('\n--- TC-SA-05: Concurrent opposing deactivation requests ---');

    // Restore both A and B to active Super Admins
    await pool.query(
      'UPDATE users SET role_id = ?, is_active = 1 WHERE user_id IN (?, ?)',
      [ROLE_ID.SUPER_ADMIN, userAId, userBId]
    );

    // Fresh logins for both A and B
    const authA5 = await loginAs(SA_A_EMAIL, FIXTURE_PASSWORD);
    const authB5 = await loginAs(SA_B_EMAIL, FIXTURE_PASSWORD);

    // Verify both are active Super Admins before concurrent firing
    const [preBoth5] = await pool.query(
      'SELECT user_id, role_id, is_active FROM users WHERE user_id IN (?, ?)',
      [userAId, userBId]
    );
    assert(
      preBoth5.length === 2 && preBoth5.every((u) => u.role_id === ROLE_ID.SUPER_ADMIN && u.is_active === 1),
      'TC-SA-05: Both A and B are active Super Admins before concurrent deactivation firing'
    );

    // Fire truly concurrent opposing deactivation requests:
    // Request 1: A deactivates B
    // Request 2: B deactivates A
    const [resDeactB, resDeactA] = await Promise.all([
      apiRequest(`/api/users/${userBId}/status`, {
        method: 'PATCH',
        token: authA5.token,
        body: { is_active: false },
      }),
      apiRequest(`/api/users/${userAId}/status`, {
        method: 'PATCH',
        token: authB5.token,
        body: { is_active: false },
      }),
    ]);

    // Transaction serialization & row-locking must allow AT MOST ONE operation to succeed
    const successCount5 = (resDeactB.status === 200 ? 1 : 0) + (resDeactA.status === 200 ? 1 : 0);
    const rejectedCount5 =
      ([401, 403].includes(resDeactB.status) ? 1 : 0) + ([401, 403].includes(resDeactA.status) ? 1 : 0);

    assert(successCount5 === 1, 'TC-SA-05: Exactly one deactivation request succeeded with 200 OK');
    assert(rejectedCount5 === 1, 'TC-SA-05: Opposing deactivation request was rejected (401/403)');
    assert(
      resDeactB.status !== 500 && resDeactA.status !== 500,
      'TC-SA-05: No database deadlocks or 500 errors occurred under concurrent deactivation'
    );

    // Inspect database: Exactly one remains active (is_active: 1), the other is inactive (is_active: 0)
    const [postBoth5] = await pool.query(
      'SELECT user_id, role_id, is_active FROM users WHERE user_id IN (?, ?)',
      [userAId, userBId]
    );
    const activeSaCount5 = postBoth5.filter((u) => u.role_id === ROLE_ID.SUPER_ADMIN && u.is_active === 1).length;
    const inactiveSaCount5 = postBoth5.filter((u) => u.role_id === ROLE_ID.SUPER_ADMIN && u.is_active === 0).length;

    assert(activeSaCount5 === 1, 'TC-SA-05: Exactly one Super Admin remains active between A and B in database');
    assert(inactiveSaCount5 === 1, 'TC-SA-05: Exactly one Super Admin was deactivated (is_active = 0) in database');

    // =============================================================
    // SCENARIO 6: TC-SA-06 — Unrelated user changes remain functional
    // =============================================================
    console.log('\n--- TC-SA-06: Unrelated user changes remain functional ---');

    // Ensure A is active Super Admin and C is active Staff user
    await pool.query('UPDATE users SET role_id = ?, is_active = 1 WHERE user_id = ?', [ROLE_ID.SUPER_ADMIN, userAId]);
    await pool.query('UPDATE users SET role_id = ?, is_active = 1 WHERE user_id = ?', [ROLE_ID.STAFF, userCId]);

    const authA6 = await loginAs(SA_A_EMAIL, FIXTURE_PASSWORD);

    // Action 1: A promotes Staff C to Admin (role_id: 1)
    const promoteC = await apiRequest(`/api/users/${userCId}`, {
      method: 'PUT',
      token: authA6.token,
      body: {
        full_name: 'Test Staff User C (Promoted to Admin)',
        division_id: 1,
        role_id: ROLE_ID.ADMIN,
      },
    });
    assert(promoteC.status === 200, 'TC-SA-06: Promoting non-Super Admin C to Admin returns 200 OK');
    const [checkC1] = await pool.query('SELECT role_id FROM users WHERE user_id = ?', [userCId]);
    assert(checkC1[0]?.role_id === ROLE_ID.ADMIN, 'TC-SA-06: User C role successfully updated to Admin in DB');

    // Action 2: A deactivates user C
    const deactC = await apiRequest(`/api/users/${userCId}/status`, {
      method: 'PATCH',
      token: authA6.token,
      body: { is_active: false },
    });
    assert(deactC.status === 200, 'TC-SA-06: Deactivating non-Super Admin C returns 200 OK');
    const [checkC2] = await pool.query('SELECT is_active FROM users WHERE user_id = ?', [userCId]);
    assert(Number(checkC2[0]?.is_active) === 0, 'TC-SA-06: User C is_active successfully updated to 0 in DB');

    // Action 3: A reactivates user C
    const reactC = await apiRequest(`/api/users/${userCId}/status`, {
      method: 'PATCH',
      token: authA6.token,
      body: { is_active: true },
    });
    assert(reactC.status === 200, 'TC-SA-06: Reactivating user C returns 200 OK');
    const [checkC3] = await pool.query('SELECT is_active FROM users WHERE user_id = ?', [userCId]);
    assert(Number(checkC3[0]?.is_active) === 1, 'TC-SA-06: User C is_active successfully restored to 1 in DB');

    // Action 4: A changes C back to Staff (role_id: 2)
    const demoteC = await apiRequest(`/api/users/${userCId}`, {
      method: 'PUT',
      token: authA6.token,
      body: {
        full_name: 'Test Staff User C (Reverted to Staff)',
        division_id: 1,
        role_id: ROLE_ID.STAFF,
      },
    });
    assert(demoteC.status === 200, 'TC-SA-06: Changing user C role back to Staff returns 200 OK');
    const [checkC4] = await pool.query('SELECT role_id FROM users WHERE user_id = ?', [userCId]);
    assert(checkC4[0]?.role_id === ROLE_ID.STAFF, 'TC-SA-06: User C role successfully restored to Staff in DB');
  } finally {
    console.log('\n--- Cleaning Up Test Fixtures ---');

    for (const [name, uid] of [
      ['Super Admin A', userAId],
      ['Super Admin B', userBId],
      ['Staff User C', userCId],
    ]) {
      if (uid) {
        try {
          await sessionRepository.deleteAllSessionsByUserId(uid);
          await userRepository.deleteById(uid);
          console.log(`  [CLEANUP] Deleted ${name} fixture (ID: ${uid})`);
        } catch (err) {
          console.error(`  [CLEANUP_ERROR] Failed to clean up ${name} (ID: ${uid}):`, err.message);
          testsFailed++;
        }
      }
    }

    if (server) {
      try {
        await new Promise((resolve, reject) => {
          server.close((err) => (err ? reject(err) : resolve()));
        });
        console.log('  [CLEANUP] Closed test HTTP server');
      } catch (err) {
        console.error('  [CLEANUP_ERROR] Failed to close test HTTP server:', err.message);
        testsFailed++;
      }
    }

    try {
      await pool.end();
      console.log('  [CLEANUP] Closed test database pool');
    } catch (err) {
      console.error('  [CLEANUP_ERROR] Failed to close test database pool:', err.message);
      testsFailed++;
    }
  }

  console.log('\n===============================================================');
  console.log(`TEST SUMMARY: ${testsPassed} passed, ${testsFailed} failed`);
  console.log('===============================================================\n');

  if (testsFailed > 0) {
    process.exit(1);
  }
}

// Only execute automatically when run directly as CLI entry point
if (require.main === module) {
  run()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Test execution error:', err);
      process.exit(1);
    });
}

module.exports = { run };

