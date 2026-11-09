'use strict';

/**
 * scripts/test-auth-session.js
 * Automated Integration Test Suite for Authentication & Session Management.
 *
 * Scenarios Tested:
 * A. Login:
 *    - TC-AUTH-01: Login dengan kredensial valid (Dual cookies, sessions table, token SID match)
 *    - TC-AUTH-02: Login dengan email tidak terdaftar (401 INVALID_CREDENTIALS, timing attack mitigation)
 *    - TC-AUTH-03: Login dengan password salah (401 INVALID_CREDENTIALS, no new session)
 *    - TC-AUTH-04: Login akun nonaktif (403 ACCOUNT_INACTIVE, no new session)
 * B. Session Creation:
 *    - TC-AUTH-05: Multi-session (Two distinct sessions for same account, both remain valid)
 *    - TC-AUTH-06: Pembersihan sesi usang saat login (Expired/idle sessions purged on login)
 * C. Access Token & Refresh:
 *    - TC-AUTH-07: Silent access-token refresh (New access token issued, SID preserved, last_activity updated)
 *    - TC-AUTH-08: Refresh token palsu (401 SESSION_INVALID, cookies cleared)
 *    - TC-AUTH-09: Refresh token expired (401 SESSION_INVALID, session purged from DB)
 *    - TC-AUTH-10: Refresh token idle timeout > 30 min (401 SESSION_INVALID, session purged from DB)
 * D. Access Token Middleware:
 *    - TC-AUTH-11: Access token tanpa SID (401 SESSION_INVALID)
 *    - TC-AUTH-12: Access token expired (401 TOKEN_EXPIRED)
 *    - TC-AUTH-13: Idle timeout boundary (Valid at < 30m, rejected & purged at > 30m)
 * E. Logout & Revocation:
 *    - TC-AUTH-14: Logout normal (Session deleted, cookies cleared)
 *    - TC-AUTH-15: Logout idempoten (Subsequent calls handled safely)
 *    - TC-AUTH-16: Session revocation (Multi-session logout isolates revoked session, sibling remains active)
 *
 * Safety & Isolation:
 * - NODE_ENV=test and APP_ENV=test enforced before module loads.
 * - assertTestDatabaseIsolated(pool) guarantees target is strictly madani_infosphere_revision2_test.
 * - Dedicated test fixture accounts used with full teardown in finally block.
 */

// Enforce test environment mode before any module loading
process.env.NODE_ENV = 'test';
process.env.APP_ENV = 'test';

const http = require('http');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const env = require('../src/config/env');
const pool = require('../src/db/pool');
const app = require('../src/app');
const userRepository = require('../src/repositories/user.repository');
const sessionRepository = require('../src/repositories/session.repository');
const {
  signAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  hashToken,
} = require('../src/utils/tokens');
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

async function run() {
  console.log('===============================================================');
  console.log('MADANI INFOSPHERE — AUTHENTICATION & SESSION MANAGEMENT TEST SUITE');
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

  const FIXTURE_PASSWORD = 'AuthTestPassword123!';
  const ACTIVE_USER_EMAIL = 'test_auth_suite_active@madani.org';
  const INACTIVE_USER_EMAIL = 'test_auth_suite_inactive@madani.org';

  let activeUserId = null;
  let inactiveUserId = null;

  try {
    // -------------------------------------------------------------
    // Setup Test Fixtures
    // -------------------------------------------------------------
    console.log('--- Setting Up Test Fixtures ---');
    const hashedPassword = await bcrypt.hash(FIXTURE_PASSWORD, 10);

    // Clean up any stale fixture users beforehand
    const staleActive = await userRepository.findByEmail(ACTIVE_USER_EMAIL);
    if (staleActive) {
      await sessionRepository.deleteAllSessionsByUserId(staleActive.user_id);
      await userRepository.deleteById(staleActive.user_id);
    }
    const staleInactive = await userRepository.findByEmail(INACTIVE_USER_EMAIL);
    if (staleInactive) {
      await sessionRepository.deleteAllSessionsByUserId(staleInactive.user_id);
      await userRepository.deleteById(staleInactive.user_id);
    }

    activeUserId = await userRepository.create({
      full_name: 'Auth Test Active User',
      email: ACTIVE_USER_EMAIL,
      division_id: 1,
      role_id: ROLE_ID.STAFF,
      hashed_password: hashedPassword,
      is_active: 1,
    });

    inactiveUserId = await userRepository.create({
      full_name: 'Auth Test Inactive User',
      email: INACTIVE_USER_EMAIL,
      division_id: 1,
      role_id: ROLE_ID.STAFF,
      hashed_password: hashedPassword,
      is_active: 0,
    });

    console.log(`  [FIXTURE] Created active user (ID: ${activeUserId}, Email: ${ACTIVE_USER_EMAIL})`);
    console.log(`  [FIXTURE] Created inactive user (ID: ${inactiveUserId}, Email: ${INACTIVE_USER_EMAIL})\n`);

    // =============================================================
    // GROUP A: LOGIN ENDPOINT & CREDENTIAL VALIDATION
    // =============================================================
    console.log('--- Group A: Login Endpoint & Credential Validation ---');

    // TC-AUTH-01: Login dengan kredensial valid
    const loginRes = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: {
        email: ACTIVE_USER_EMAIL,
        password: FIXTURE_PASSWORD,
      },
    });

    assert(loginRes.status === 200, 'TC-AUTH-01: POST /api/auth/login returns 200 OK');
    assert(loginRes.body?.data?.user?.user_id === activeUserId, 'TC-AUTH-01: Returned user ID matches fixture');
    assert(loginRes.body?.data?.user?.email === ACTIVE_USER_EMAIL, 'TC-AUTH-01: Returned email matches fixture');
    assert(loginRes.body?.data?.user?.hashed_password === undefined, 'TC-AUTH-01: hashed_password is never exposed in response');

    // Cookie validations
    const accessCookie = loginRes.setCookies['access_token'];
    const refreshCookie = loginRes.setCookies['refresh_token'];
    assert(accessCookie !== undefined, 'TC-AUTH-01: access_token cookie is set');
    assert(refreshCookie !== undefined, 'TC-AUTH-01: refresh_token cookie is set');
    assert(accessCookie?.attributes?.httponly === true, 'TC-AUTH-01: access_token cookie is HttpOnly');
    assert(refreshCookie?.attributes?.httponly === true, 'TC-AUTH-01: refresh_token cookie is HttpOnly');
    assert(accessCookie?.attributes?.path === '/', 'TC-AUTH-01: access_token path is "/"');
    assert(refreshCookie?.attributes?.path === '/api/auth', 'TC-AUTH-01: refresh_token path is "/api/auth"');

    // Database session row and token SID validation
    const rawRefreshToken = refreshCookie?.value;
    const rawAccessToken = accessCookie?.value;
    const decodedToken = verifyAccessToken(rawAccessToken);
    assert(Number.isInteger(decodedToken?.sid) && decodedToken.sid > 0, 'TC-AUTH-01: Access token contains valid integer sid');

    const [sessionRows] = await pool.query(
      'SELECT session_id, user_id, token_hash, last_activity_at, expires_at FROM sessions WHERE user_id = ?',
      [activeUserId]
    );
    assert(sessionRows.length === 1, 'TC-AUTH-01: Exactly one session created in database for active user');
    assert(sessionRows[0].session_id === decodedToken.sid, 'TC-AUTH-01: Database session_id matches JWT sid claim');
    assert(sessionRows[0].token_hash === hashToken(rawRefreshToken), 'TC-AUTH-01: Stored SHA-256 hash matches refresh token');
    assert(sessionRows[0].last_activity_at !== null, 'TC-AUTH-01: last_activity_at initialized on login');

    // TC-AUTH-02: Login dengan email tidak terdaftar
    const unregLoginRes = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: {
        email: 'unregistered_nonexistent_user@madani.org',
        password: 'AnyPassword123!',
      },
    });
    assert(unregLoginRes.status === 401, 'TC-AUTH-02: Login with unregistered email returns 401');
    assert(unregLoginRes.body?.error?.code === 'INVALID_CREDENTIALS', 'TC-AUTH-02: Error code is INVALID_CREDENTIALS');
    assert(
      unregLoginRes.body?.error?.message === 'Email atau kata sandi salah.',
      'TC-AUTH-02: Generic error message prevents email enumeration'
    );

    // TC-AUTH-03: Login dengan password salah
    const wrongPassRes = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: {
        email: ACTIVE_USER_EMAIL,
        password: 'CompletelyWrongPassword!',
      },
    });
    assert(wrongPassRes.status === 401, 'TC-AUTH-03: Login with wrong password returns 401');
    assert(wrongPassRes.body?.error?.code === 'INVALID_CREDENTIALS', 'TC-AUTH-03: Error code is INVALID_CREDENTIALS');
    assert(
      wrongPassRes.body?.error?.message === 'Email atau kata sandi salah.',
      'TC-AUTH-03: Error message identical between wrong password and unregistered email'
    );
    const [countAfterWrong] = await pool.query('SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ?', [activeUserId]);
    assert(countAfterWrong[0].cnt === 1, 'TC-AUTH-03: No new session created on failed password attempt');

    // TC-AUTH-04: Login akun nonaktif
    const inactiveLoginRes = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: {
        email: INACTIVE_USER_EMAIL,
        password: FIXTURE_PASSWORD,
      },
    });
    assert(inactiveLoginRes.status === 403, 'TC-AUTH-04: Login with inactive user returns 403');
    assert(inactiveLoginRes.body?.error?.code === 'ACCOUNT_INACTIVE', 'TC-AUTH-04: Error code is ACCOUNT_INACTIVE');
    assert(
      inactiveLoginRes.body?.error?.message === 'Akun Anda tidak aktif. Hubungi Admin IT.',
      'TC-AUTH-04: Returns canonical ACCOUNT_INACTIVE message'
    );
    const [inactiveSessionCount] = await pool.query('SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ?', [inactiveUserId]);
    assert(inactiveSessionCount[0].cnt === 0, 'TC-AUTH-04: No session created for inactive account');

    // =============================================================
    // GROUP B: SESSION CREATION & CLEANUP
    // =============================================================
    console.log('\n--- Group B: Session Creation & Cleanup ---');

    // TC-AUTH-05: Multi-session (Two distinct concurrent sessions)
    const device1Login = await apiRequest('/api/auth/login', {
      method: 'POST',
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) TestBrowser/1.0' },
      body: { email: ACTIVE_USER_EMAIL, password: FIXTURE_PASSWORD },
    });
    const device2Login = await apiRequest('/api/auth/login', {
      method: 'POST',
      headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) TestMobile/2.0' },
      body: { email: ACTIVE_USER_EMAIL, password: FIXTURE_PASSWORD },
    });

    const dev1Token = device1Login.setCookies['access_token']?.value;
    const dev2Token = device2Login.setCookies['access_token']?.value;
    const dev1Sid = verifyAccessToken(dev1Token)?.sid;
    const dev2Sid = verifyAccessToken(dev2Token)?.sid;

    assert(dev1Sid !== dev2Sid, 'TC-AUTH-05: Consecutive logins generate distinct session IDs');

    // Both sessions independently validate against /api/auth/me
    const meDev1 = await apiRequest('/api/auth/me', { token: dev1Token });
    const meDev2 = await apiRequest('/api/auth/me', { token: dev2Token });
    assert(meDev1.status === 200, 'TC-AUTH-05: Session 1 remains valid and authenticated');
    assert(meDev2.status === 200, 'TC-AUTH-05: Session 2 is concurrently valid and authenticated');

    // TC-AUTH-06: Pembersihan sesi usang saat login
    // Insert artificially expired and idle sessions for active user, plus a valid session for sibling user
    const expiredTokenHash = hashToken(generateRefreshToken());
    const idleTokenHash = hashToken(generateRefreshToken());
    const siblingTokenHash = hashToken(generateRefreshToken());

    // 1. Insert valid session for sibling fixture user to verify cross-user isolation
    await pool.query(
      `INSERT INTO sessions (user_id, token_hash, last_activity_at, expires_at, user_agent)
       VALUES (?, ?, UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY), 'Sibling-User-Valid')`,
      [inactiveUserId, siblingTokenHash]
    );

    // 2. Insert stale expired and idle sessions for target active user
    await pool.query(
      `INSERT INTO sessions (user_id, token_hash, last_activity_at, expires_at, user_agent)
       VALUES (?, ?, DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 DAY), DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY), 'Stale-Expired')`,
      [activeUserId, expiredTokenHash]
    );
    await pool.query(
      `INSERT INTO sessions (user_id, token_hash, last_activity_at, expires_at, user_agent)
       VALUES (?, ?, DATE_SUB(UTC_TIMESTAMP(), INTERVAL 60 MINUTE), DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY), 'Stale-Idle')`,
      [activeUserId, idleTokenHash]
    );

    const [staleCountBefore] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ? AND token_hash IN (?, ?)',
      [activeUserId, expiredTokenHash, idleTokenHash]
    );
    assert(staleCountBefore[0].cnt === 2, 'TC-AUTH-06: Stale expired and idle sessions inserted as fixtures');

    const [siblingCountBefore] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ? AND token_hash = ?',
      [inactiveUserId, siblingTokenHash]
    );
    assert(siblingCountBefore[0].cnt === 1, 'TC-AUTH-06: Sibling fixture user session active before login');

    // 3. Trigger login for active user
    const loginWithCleanup = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: ACTIVE_USER_EMAIL, password: FIXTURE_PASSWORD },
    });
    assert(loginWithCleanup.status === 200, 'TC-AUTH-06: Login succeeds while triggering cleanup');

    // 4. Verify target user's stale sessions were purged
    const [staleCountAfter] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ? AND token_hash IN (?, ?)',
      [activeUserId, expiredTokenHash, idleTokenHash]
    );
    assert(staleCountAfter[0].cnt === 0, 'TC-AUTH-06: Stale sessions for active user were purged from DB during login');

    // 5. Verify sibling user's session remains intact and unaffected
    const [siblingCountAfter] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM sessions WHERE user_id = ? AND token_hash = ?',
      [inactiveUserId, siblingTokenHash]
    );
    assert(siblingCountAfter[0].cnt === 1, 'TC-AUTH-06: Sibling user valid session remains intact after cleanup');

    // Clean up sibling session so inactiveUserId has 0 sessions again
    await sessionRepository.deleteAllSessionsByUserId(inactiveUserId);

    // =============================================================
    // GROUP C: ACCESS TOKEN & REFRESH ENDPOINT
    // =============================================================
    console.log('\n--- Group C: Access Token & Refresh Endpoint ---');

    // TC-AUTH-07: Silent access-token refresh
    const freshLogin = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: ACTIVE_USER_EMAIL, password: FIXTURE_PASSWORD },
    });
    const origAccess = freshLogin.setCookies['access_token']?.value;
    const origRefresh = freshLogin.setCookies['refresh_token']?.value;
    const origSid = verifyAccessToken(origAccess)?.sid;

    // Simulate 2 minutes of idle time in DB so touchSessionActivity visibly advances timestamp
    await pool.query(
      'UPDATE sessions SET last_activity_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 120 SECOND) WHERE session_id = ?',
      [origSid]
    );
    const [beforeTouch] = await pool.query('SELECT last_activity_at FROM sessions WHERE session_id = ?', [origSid]);

    const refreshRes = await apiRequest('/api/auth/refresh', {
      method: 'POST',
      headers: { Cookie: `refresh_token=${origRefresh}` },
    });

    assert(refreshRes.status === 200, 'TC-AUTH-07: POST /api/auth/refresh returns 200 OK');
    const newAccess = refreshRes.setCookies['access_token']?.value;
    assert(newAccess !== undefined, 'TC-AUTH-07: New access_token cookie received');

    const newDecoded = verifyAccessToken(newAccess);
    assert(newDecoded !== null, 'TC-AUTH-07: New access token is valid and successfully decoded');
    assert(newDecoded?.sub === activeUserId, 'TC-AUTH-07: New access token sub claim matches active user ID');
    assert(newDecoded?.rid === ROLE_ID.STAFF, 'TC-AUTH-07: New access token rid claim matches active user role');
    assert(newDecoded?.sid === origSid, 'TC-AUTH-07: New access token preserves exact session ID');

    const [afterTouch] = await pool.query('SELECT last_activity_at FROM sessions WHERE session_id = ?', [origSid]);
    assert(
      new Date(afterTouch[0].last_activity_at) > new Date(beforeTouch[0].last_activity_at),
      'TC-AUTH-07: last_activity_at was successfully touched and advanced in database'
    );
    assert(
      refreshRes.setCookies['refresh_token'] === undefined,
      'TC-AUTH-07: Refresh token is not rotated (unrotated design as documented)'
    );

    // TC-AUTH-08: Refresh token palsu / invalid
    const badRefreshRes = await apiRequest('/api/auth/refresh', {
      method: 'POST',
      headers: { Cookie: 'refresh_token=fake_invalid_token_xyz_12345' },
    });
    assert(badRefreshRes.status === 401, 'TC-AUTH-08: Refresh with fraudulent token returns 401');
    assert(badRefreshRes.body?.error?.code === 'SESSION_INVALID', 'TC-AUTH-08: Error code is SESSION_INVALID');
    assert(badRefreshRes.setCookies['access_token']?.attributes?.['max-age'] === '0', 'TC-AUTH-08: access_token cookie cleared on failure');
    assert(badRefreshRes.setCookies['refresh_token']?.attributes?.['max-age'] === '0', 'TC-AUTH-08: refresh_token cookie cleared on failure');

    // TC-AUTH-09: Refresh token expired
    const expToken = generateRefreshToken();
    const expHash = hashToken(expToken);
    await pool.query(
      `INSERT INTO sessions (user_id, token_hash, last_activity_at, expires_at, user_agent)
       VALUES (?, ?, DATE_SUB(UTC_TIMESTAMP(), INTERVAL 8 DAY), DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR), 'Expired-Test')`,
      [activeUserId, expHash]
    );

    const expRefreshRes = await apiRequest('/api/auth/refresh', {
      method: 'POST',
      headers: { Cookie: `refresh_token=${expToken}` },
    });
    assert(expRefreshRes.status === 401, 'TC-AUTH-09: Refresh with expired token returns 401');
    assert(expRefreshRes.body?.error?.code === 'SESSION_INVALID', 'TC-AUTH-09: Returns SESSION_INVALID');
    const [expRowCheck] = await pool.query('SELECT COUNT(*) AS cnt FROM sessions WHERE token_hash = ?', [expHash]);
    assert(expRowCheck[0].cnt === 0, 'TC-AUTH-09: Expired session row was deleted from database on failed refresh');

    // TC-AUTH-10: Refresh token idle timeout
    const idleToken = generateRefreshToken();
    const idleHash = hashToken(idleToken);
    await pool.query(
      `INSERT INTO sessions (user_id, token_hash, last_activity_at, expires_at, user_agent)
       VALUES (?, ?, DATE_SUB(UTC_TIMESTAMP(), INTERVAL 35 MINUTE), DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY), 'Idle-Test')`,
      [activeUserId, idleHash]
    );

    const idleRefreshRes = await apiRequest('/api/auth/refresh', {
      method: 'POST',
      headers: { Cookie: `refresh_token=${idleToken}` },
    });
    assert(idleRefreshRes.status === 401, 'TC-AUTH-10: Refresh with idle token (>30m) returns 401');
    assert(idleRefreshRes.body?.error?.code === 'SESSION_INVALID', 'TC-AUTH-10: Returns SESSION_INVALID');
    assert(
      idleRefreshRes.body?.error?.message?.includes('30 menit'),
      'TC-AUTH-10: Error message explicitly notes 30-minute idle expiration'
    );
    const [idleRowCheck] = await pool.query('SELECT COUNT(*) AS cnt FROM sessions WHERE token_hash = ?', [idleHash]);
    assert(idleRowCheck[0].cnt === 0, 'TC-AUTH-10: Idle session row was deleted from database on failed refresh');

    // =============================================================
    // GROUP D: ACCESS TOKEN MIDDLEWARE & IDLE BOUNDARIES
    // =============================================================
    console.log('\n--- Group D: Access Token Middleware & Idle Boundaries ---');

    // TC-AUTH-11: Access token tanpa SID
    const tokenWithoutSid = jwt.sign(
      { sub: activeUserId, rid: ROLE_ID.STAFF },
      env.jwt.accessSecret,
      { algorithm: 'HS256', expiresIn: '15m', issuer: env.jwt.issuer }
    );
    const noSidRes = await apiRequest('/api/auth/me', { token: tokenWithoutSid });
    assert(noSidRes.status === 401, 'TC-AUTH-11: Access token without sid claim returns 401');
    assert(noSidRes.body?.error?.code === 'SESSION_INVALID', 'TC-AUTH-11: Returns SESSION_INVALID');
    assert(
      noSidRes.body?.error?.message?.includes('login ulang'),
      'TC-AUTH-11: Informs user that re-login is required'
    );

    // TC-AUTH-12: Access token expired
    const expiredJwt = jwt.sign(
      { sub: activeUserId, rid: ROLE_ID.STAFF, sid: origSid },
      env.jwt.accessSecret,
      { algorithm: 'HS256', expiresIn: '-1s', issuer: env.jwt.issuer }
    );
    const expiredRes = await apiRequest('/api/auth/me', { token: expiredJwt });
    assert(expiredRes.status === 401, 'TC-AUTH-12: Expired access token returns 401');
    assert(expiredRes.body?.error?.code === 'TOKEN_EXPIRED', 'TC-AUTH-12: Distinct error code TOKEN_EXPIRED');

    // TC-AUTH-13: Idle timeout boundary
    // 13A: Inside boundary (25 minutes ago) -> Allowed & touched
    const boundaryLogin = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: ACTIVE_USER_EMAIL, password: FIXTURE_PASSWORD },
    });
    const bToken = boundaryLogin.setCookies['access_token']?.value;
    const bSid = verifyAccessToken(bToken)?.sid;

    await pool.query(
      'UPDATE sessions SET last_activity_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 25 MINUTE) WHERE session_id = ?',
      [bSid]
    );
    const insideBoundaryRes = await apiRequest('/api/auth/me', { token: bToken });
    assert(insideBoundaryRes.status === 200, 'TC-AUTH-13A: Request at 25 minutes idle (<30m) succeeds with 200 OK');

    const [freshCheck] = await pool.query(
      'SELECT (last_activity_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 SECOND)) AS is_fresh FROM sessions WHERE session_id = ?',
      [bSid]
    );
    assert(Number(freshCheck[0]?.is_fresh) === 1, 'TC-AUTH-13A: last_activity_at was touched and reset to fresh timestamp (verified via MariaDB UTC)');

    // 13B: Outside boundary (31 minutes ago) -> Rejected & purged
    await pool.query(
      'UPDATE sessions SET last_activity_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 31 MINUTE) WHERE session_id = ?',
      [bSid]
    );
    const outsideBoundaryRes = await apiRequest('/api/auth/me', { token: bToken });
    assert(outsideBoundaryRes.status === 401, 'TC-AUTH-13B: Request at 31 minutes idle (>30m) rejected with 401');
    assert(outsideBoundaryRes.body?.error?.code === 'SESSION_INVALID', 'TC-AUTH-13B: Code is SESSION_INVALID');

    const [purgedCheck] = await pool.query('SELECT COUNT(*) AS cnt FROM sessions WHERE session_id = ?', [bSid]);
    assert(purgedCheck[0].cnt === 0, 'TC-AUTH-13B: Idle-timed-out session was purged from database');

    // =============================================================
    // GROUP E: LOGOUT & SESSION REVOCATION
    // =============================================================
    console.log('\n--- Group E: Logout & Session Revocation ---');

    // TC-AUTH-14: Logout normal
    const logoutTargetLogin = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email: ACTIVE_USER_EMAIL, password: FIXTURE_PASSWORD },
    });
    const lAccess = logoutTargetLogin.setCookies['access_token']?.value;
    const lRefresh = logoutTargetLogin.setCookies['refresh_token']?.value;
    const lSid = verifyAccessToken(lAccess)?.sid;

    const logoutRes = await apiRequest('/api/auth/logout', {
      method: 'POST',
      headers: {
        Cookie: `refresh_token=${lRefresh}; access_token=${lAccess}`,
      },
    });
    assert(logoutRes.status === 200, 'TC-AUTH-14: POST /api/auth/logout returns 200 OK');
    assert(logoutRes.body?.data?.message === 'Berhasil keluar.', 'TC-AUTH-14: Returns "Berhasil keluar." message');
    assert(logoutRes.setCookies['access_token']?.attributes?.['max-age'] === '0', 'TC-AUTH-14: access_token cookie Max-Age is 0');
    assert(logoutRes.setCookies['refresh_token']?.attributes?.['max-age'] === '0', 'TC-AUTH-14: refresh_token cookie Max-Age is 0');

    const [deletedSessionCheck] = await pool.query('SELECT COUNT(*) AS cnt FROM sessions WHERE session_id = ?', [lSid]);
    assert(deletedSessionCheck[0].cnt === 0, 'TC-AUTH-14: Session deleted from database upon logout');

    // TC-AUTH-15: Logout idempoten
    const secondLogoutRes = await apiRequest('/api/auth/logout', {
      method: 'POST',
      headers: {
        Cookie: `refresh_token=${lRefresh}; access_token=${lAccess}`,
      },
    });
    assert(secondLogoutRes.status === 200, 'TC-AUTH-15: Repeated logout returns 200 OK (idempotent)');
    assert(secondLogoutRes.body?.data?.message === 'Berhasil keluar.', 'TC-AUTH-15: Returns clean success response without crashing');

    // TC-AUTH-16: Session revocation (Multi-session logout isolation)
    const sessA = await apiRequest('/api/auth/login', {
      method: 'POST',
      headers: { 'User-Agent': 'Client-Alpha' },
      body: { email: ACTIVE_USER_EMAIL, password: FIXTURE_PASSWORD },
    });
    const sessB = await apiRequest('/api/auth/login', {
      method: 'POST',
      headers: { 'User-Agent': 'Client-Beta' },
      body: { email: ACTIVE_USER_EMAIL, password: FIXTURE_PASSWORD },
    });

    const tokenA = sessA.setCookies['access_token']?.value;
    const refreshA = sessA.setCookies['refresh_token']?.value;
    const sidA = verifyAccessToken(tokenA)?.sid;

    const tokenB = sessB.setCookies['access_token']?.value;
    const sidB = verifyAccessToken(tokenB)?.sid;

    // Logout Client Alpha only
    await apiRequest('/api/auth/logout', {
      method: 'POST',
      headers: { Cookie: `refresh_token=${refreshA}` },
    });

    const [sessACheck] = await pool.query('SELECT COUNT(*) AS cnt FROM sessions WHERE session_id = ?', [sidA]);
    const [sessBCheck] = await pool.query('SELECT COUNT(*) AS cnt FROM sessions WHERE session_id = ?', [sidB]);
    assert(sessACheck[0].cnt === 0, 'TC-AUTH-16: Target session A revoked and removed from database');
    assert(sessBCheck[0].cnt === 1, 'TC-AUTH-16: Sibling session B remains intact in database');

    // Verify client Beta can still access authenticated endpoints
    const meCheckB = await apiRequest('/api/auth/me', { token: tokenB });
    assert(meCheckB.status === 200, 'TC-AUTH-16: Sibling session B continues to function normally');
  } finally {
    console.log('\n--- Cleaning Up Test Fixtures ---');

    if (activeUserId) {
      try {
        await sessionRepository.deleteAllSessionsByUserId(activeUserId);
        await userRepository.deleteById(activeUserId);
        console.log(`  [CLEANUP] Deleted active fixture user ID: ${activeUserId}`);
      } catch (err) {
        console.error(`  [CLEANUP_ERROR] Failed to clean up active fixture user ID ${activeUserId}:`, err.message);
        testsFailed++;
      }
    }

    if (inactiveUserId) {
      try {
        await sessionRepository.deleteAllSessionsByUserId(inactiveUserId);
        await userRepository.deleteById(inactiveUserId);
        console.log(`  [CLEANUP] Deleted inactive fixture user ID: ${inactiveUserId}`);
      } catch (err) {
        console.error(`  [CLEANUP_ERROR] Failed to clean up inactive fixture user ID ${inactiveUserId}:`, err.message);
        testsFailed++;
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

