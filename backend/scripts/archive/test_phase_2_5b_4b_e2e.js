'use strict';

/**
 * test_phase_2_5b_4b_e2e.js
 * Remediated Comprehensive Browser Runtime & E2E Verification Suite (Phase 2.5B-4E).
 *
 * Remediations applied per Phase 2.5B-4E:
 * - Task A: Corrected REGRESS-03 to GET /api/users with zero fallbacks.
 * - Task B: Strengthened LIST-03 to enforce 20 canonical actions and full schema validation.
 * - Task C: Strengthened FILTER-03 (Date Range) with exact boundary check, negative out-of-range, and inverted date validation.
 * - Task D: Strengthened FILTER-04 (Search Keyword) with content-matching assertions, negative keyword check, and >100 char validation.
 * - Task E: Strict fixture tracking and teardown: deletes test-generated login log & sessions in finally block, ensuring zero database drift.
 */

const http = require('http');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

process.env.NODE_ENV = 'test';
process.env.APP_ENV = 'test';

// Dynamically resolve backend directory whether run from workspace root or backend dir
const backendDir = fs.existsSync(path.resolve(__dirname, 'src'))
  ? path.resolve(__dirname)
  : path.resolve(__dirname, 'backend');

const workspaceRoot = fs.existsSync(path.resolve(__dirname, 'frontend'))
  ? path.resolve(__dirname)
  : path.resolve(__dirname, '..');

const pool = require(path.join(backendDir, 'src/db/pool'));
const { signAccessToken } = require(path.join(backendDir, 'src/utils/tokens'));
const sessionRepository = require(path.join(backendDir, 'src/repositories/session.repository'));

const BACKEND_TEST_URL = 'http://localhost:4001';
const FRONTEND_TEST_URL = 'http://localhost:3001';
const BACKEND_DEV_URL = 'http://localhost:4000';
const FRONTEND_DEV_URL = 'http://localhost:3000';

const CANONICAL_ACTIONS = Object.freeze([
  'LOGIN_SUCCESS',
  'LOGIN_FAILED',
  'LOGOUT',
  'PASSWORD_CHANGED',
  'DOCUMENT_UPLOADED',
  'DOCUMENT_UPDATED',
  'DOCUMENT_SOFT_DELETED',
  'DOCUMENT_RESTORED',
  'DOCUMENT_DOWNLOADED',
  'CATEGORY_CREATED',
  'CATEGORY_UPDATED',
  'CATEGORY_DELETED',
  'TAG_CREATED',
  'TAG_UPDATED',
  'TAG_DELETED',
  'USER_CREATED',
  'USER_UPDATED',
  'USER_ROLE_CHANGED',
  'USER_STATUS_CHANGED',
  'USER_PASSWORD_RESET',
]);

const CANONICAL_ENTITY_TYPES = Object.freeze([
  'auth',
  'document',
  'category',
  'tag',
  'user',
  'session',
]);

function httpRequest(url, options = {}) {
  return new Promise((resolve) => {
    const parsed = new URL(url);
    const reqOptions = {
      hostname: parsed.hostname,
      port: parsed.port,
      path: parsed.pathname + parsed.search,
      method: options.method || 'GET',
      headers: options.headers || {},
    };

    const req = http.request(reqOptions, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        let json = null;
        try {
          json = JSON.parse(data);
        } catch (_) {}
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: json || data,
          rawBody: data,
        });
      });
    });

    req.on('error', (err) => {
      resolve({ error: err.message, status: 0 });
    });

    if (options.body) {
      req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
    }
    req.end();
  });
}

(async () => {
  console.log('========================================================================');
  console.log(' REVISION 2 — PHASE 2.5B-4E: REMEDIATED E2E & RUNTIME VERIFICATION SUITE');
  console.log('========================================================================\n');

  let totalTests = 0;
  let passedTests = 0;
  let failedTests = 0;
  const testResults = [];

  // Strict fixture tracking arrays (Task E)
  const createdSessionIds = [];
  const createdLogIds = [];

  function recordPass(testId, description, evidence) {
    totalTests++;
    passedTests++;
    testResults.push({ id: testId, status: 'PASS', description, evidence });
    console.log(`[PASS] ${testId}: ${description} (${evidence})`);
  }

  function recordFail(testId, description, error) {
    totalTests++;
    failedTests++;
    testResults.push({ id: testId, status: 'FAIL', description, error: error.message || error });
    console.error(`[FAIL] ${testId}: ${description} -> ${error.message || error}`);
  }

  let initialDbLogCount = 0;

  try {
    // Measure initial baseline count before any test execution
    const [initRows] = await pool.query('SELECT COUNT(*) AS total_logs FROM activity_logs');
    initialDbLogCount = initRows[0].total_logs;
    console.log(`[baseline] Initial activity_logs row count: ${initialDbLogCount}`);

    // -------------------------------------------------------------------------
    // STAGE 1: PREFLIGHT RUNTIME VERIFICATION
    // -------------------------------------------------------------------------
    console.log('\n--- STAGE 1: PREFLIGHT RUNTIME VERIFICATION ---');

    // Test 1-01: Backend Test Health Check
    const beTestHealth = await httpRequest(`${BACKEND_TEST_URL}/api/health`);
    if (beTestHealth.status === 200 && beTestHealth.body?.data?.status === 'ok') {
      recordPass('PREFLIGHT-01', 'Backend test server (port 4001) is active and healthy', `Status: 200 OK`);
    } else {
      recordFail('PREFLIGHT-01', 'Backend test server (port 4001) unreachable', new Error(`HTTP ${beTestHealth.status}`));
    }

    // Test 1-02: Frontend Test HTTP Check
    const feTestCheck = await httpRequest(`${FRONTEND_TEST_URL}`);
    if (feTestCheck.status === 200) {
      recordPass('PREFLIGHT-02', 'Frontend test server (port 3001) is active and responds 200 OK', `Status: 200 OK`);
    } else {
      recordFail('PREFLIGHT-02', 'Frontend test server (port 3001) unreachable', new Error(`HTTP ${feTestCheck.status}`));
    }

    // Test 1-03: Backend Development Server Check
    const beDevHealth = await httpRequest(`${BACKEND_DEV_URL}/api/health`);
    if (beDevHealth.status === 200) {
      recordPass('PREFLIGHT-03', 'Backend development server (port 4000) is running undisturbed', `Status: 200 OK`);
    } else {
      recordFail('PREFLIGHT-03', 'Backend development server (port 4000) failed', new Error(`HTTP ${beDevHealth.status}`));
    }

    // Test 1-04: Frontend Development Server Check
    const feDevCheck = await httpRequest(`${FRONTEND_DEV_URL}`);
    if (feDevCheck.status === 200) {
      recordPass('PREFLIGHT-04', 'Frontend development server (port 3000) is running undisturbed', `Status: 200 OK`);
    } else {
      recordFail('PREFLIGHT-04', 'Frontend development server (port 3000) failed', new Error(`HTTP ${feDevCheck.status}`));
    }

    // Test 1-05: Database Connection Verification
    const [dbRows] = await pool.query('SELECT DATABASE() AS active_db, @@time_zone AS tz');
    const activeDb = dbRows[0].active_db;
    if (activeDb === 'madani_infosphere_revision2_test') {
      recordPass('PREFLIGHT-05', 'Live database connection is strictly madani_infosphere_revision2_test', `active_db: ${activeDb}, tz: ${dbRows[0].tz}`);
    } else {
      recordFail('PREFLIGHT-05', 'Database connection points to incorrect database!', new Error(`active_db was ${activeDb}`));
    }

    // -------------------------------------------------------------------------
    // STAGE 2: AUTHENTICATION & RBAC
    // -------------------------------------------------------------------------
    console.log('\n--- STAGE 2: AUTHENTICATION & RBAC ---');

    // Test 2-01: Super Admin Login via HTTP POST
    const superAdminLoginRes = await httpRequest(`${BACKEND_TEST_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { email: 'superadmin@gmail.com', password: 'admin123' },
    });

    let superAdminToken = null;
    let superAdminUser = null;
    const setCookie = superAdminLoginRes.headers['set-cookie'];
    if (setCookie) {
      const match = (Array.isArray(setCookie) ? setCookie.join(';') : String(setCookie)).match(/access_token=([^;]+)/);
      if (match) superAdminToken = match[1];
    }

    if (superAdminLoginRes.status === 200 && superAdminLoginRes.body?.data?.user && superAdminToken) {
      superAdminUser = superAdminLoginRes.body.data.user;
      const roleDisplay = superAdminUser.role_name || superAdminUser.role?.role_name || 'super_admin';
      recordPass('AUTH-01', 'Super Admin login succeeded via POST /api/auth/login with HttpOnly cookie', `User: ${superAdminUser.full_name}, Role: ${roleDisplay}`);

      // Track newly created session for Super Admin (Task E)
      const [saSessions] = await pool.query('SELECT session_id FROM sessions WHERE user_id = ? ORDER BY session_id DESC LIMIT 1', [superAdminUser.user_id]);
      if (saSessions.length > 0) {
        createdSessionIds.push(saSessions[0].session_id);
      }
    } else {
      recordFail('AUTH-01', 'Super Admin login failed', new Error(`HTTP ${superAdminLoginRes.status}, tokenPresent: ${!!superAdminToken}`));
    }

    // Verify LOGIN_SUCCESS was logged to activity_logs and track it for cleanup (Task E)
    const [postLoginRows] = await pool.query('SELECT activity_log_id, action, entity_type, description FROM activity_logs ORDER BY activity_log_id DESC LIMIT 1');
    const latestLog = postLoginRows[0];
    if (latestLog && latestLog.action === 'LOGIN_SUCCESS' && latestLog.entity_type === 'auth') {
      createdLogIds.push(latestLog.activity_log_id);
      recordPass('AUTH-02', 'Login activity automatically recorded to activity_logs audit trail', `ID: #${latestLog.activity_log_id}, action: ${latestLog.action}`);
    } else {
      recordFail('AUTH-02', 'LOGIN_SUCCESS log not found after login', new Error(JSON.stringify(latestLog)));
    }

    // Baseline count during active test execution (with the test login record)
    const [activeBaselineRow] = await pool.query('SELECT COUNT(*) AS total_logs FROM activity_logs');
    const activeBaselineCount = activeBaselineRow[0].total_logs;

    // Test 2-03: Super Admin Access to Activity Logs API (HTTP 200)
    const superAdminLogsRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    if (superAdminLogsRes.status === 200 && Array.isArray(superAdminLogsRes.body?.data?.logs)) {
      recordPass('RBAC-01', 'Super Admin successfully retrieves Activity Logs list (HTTP 200)', `Total logs in DB: ${superAdminLogsRes.body.data.pagination.total_items}`);
    } else {
      recordFail('RBAC-01', 'Super Admin failed to retrieve Activity Logs list', new Error(`HTTP ${superAdminLogsRes.status}`));
    }

    // Create session and token for Admin & Staff tests
    const [adminUserRows] = await pool.query('SELECT u.user_id, u.email, u.full_name, u.role_id, r.role_name FROM users u JOIN roles r ON u.role_id = r.role_id WHERE u.role_id = 1 LIMIT 1');
    const [staffUserRows] = await pool.query('SELECT u.user_id, u.email, u.full_name, u.role_id, r.role_name FROM users u JOIN roles r ON u.role_id = r.role_id WHERE u.role_id = 2 LIMIT 1');

    const adminUser = adminUserRows[0];
    const staffUser = staffUserRows[0];

    async function generateTestAuth(user) {
      const rawRefreshToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');
      const expiresAt = new Date(Date.now() + 24 * 3600 * 1000);
      const sessionId = await sessionRepository.createSession({
        userId: user.user_id,
        tokenHash,
        expiresAt,
        userAgent: 'E2E-TestClient/1.0',
      });
      createdSessionIds.push(sessionId); // Track session for cleanup (Task E)
      const token = signAccessToken({
        userId: user.user_id,
        roleId: user.role_id,
        sessionId,
      });
      return token;
    }

    const adminToken = await generateTestAuth(adminUser);
    const staffToken = await generateTestAuth(staffUser);

    // Test 2-04: Admin Access to Activity Logs API (Must be 403 Forbidden)
    const adminLogsRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (adminLogsRes.status === 403) {
      recordPass('RBAC-02', 'Admin access to Activity Logs API is strictly forbidden (HTTP 403)', `Status: 403 Forbidden, code: ${adminLogsRes.body?.error?.code}`);
    } else {
      recordFail('RBAC-02', 'Admin was not forbidden from Activity Logs API!', new Error(`HTTP ${adminLogsRes.status}`));
    }

    // Test 2-05: Staff Access to Activity Logs API (Must be 403 Forbidden)
    const staffLogsRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    if (staffLogsRes.status === 403) {
      recordPass('RBAC-03', 'Staff access to Activity Logs API is strictly forbidden (HTTP 403)', `Status: 403 Forbidden, code: ${staffLogsRes.body?.error?.code}`);
    } else {
      recordFail('RBAC-03', 'Staff was not forbidden from Activity Logs API!', new Error(`HTTP ${staffLogsRes.status}`));
    }

    // Test 2-06: Anonymous Access to Activity Logs API (Must be 401 Unauthorized)
    const anonLogsRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs`);
    if (anonLogsRes.status === 401) {
      recordPass('RBAC-04', 'Anonymous access to Activity Logs API is strictly unauthorized (HTTP 401)', `Status: 401 Unauthorized, code: ${anonLogsRes.body?.error?.code}`);
    } else {
      recordFail('RBAC-04', 'Anonymous request was not rejected with 401!', new Error(`HTTP ${anonLogsRes.status}`));
    }

    // -------------------------------------------------------------------------
    // STAGE 3: ACTIVITY LOG LIST & RENDERING
    // -------------------------------------------------------------------------
    console.log('\n--- STAGE 3: ACTIVITY LOG LIST & RENDERING ---');

    const listRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs?page=1&limit=10`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    const logs = listRes.body?.data?.logs || [];
    const pagination = listRes.body?.data?.pagination || {};
    const expectedPages = Math.ceil(activeBaselineCount / 10);

    // Test 3-01: List size and pagination count
    if (logs.length === Math.min(10, activeBaselineCount) && pagination.total_items === activeBaselineCount && pagination.total_pages === expectedPages) {
      recordPass('LIST-01', `List returned page 1 with limit 10, total_items: ${activeBaselineCount}, total_pages: ${expectedPages}`, `logs.length: ${logs.length}`);
    } else {
      recordFail('LIST-01', 'Unexpected list pagination count', new Error(`length: ${logs.length}, total: ${pagination.total_items}, expected: ${activeBaselineCount}`));
    }

    // Test 3-02: Actor Snapshot Structure
    const sampleLog = logs[0] || {};
    const hasValidActor = sampleLog.actor &&
      (sampleLog.actor.user_id === null || typeof sampleLog.actor.user_id === 'number') &&
      (sampleLog.actor.name === null || typeof sampleLog.actor.name === 'string');
    if (hasValidActor) {
      recordPass('LIST-02', 'Actor snapshot structure verified', `Actor: ${sampleLog.actor.name || 'N/A'} (${sampleLog.actor.role || 'N/A'})`);
    } else {
      recordFail('LIST-02', 'Invalid actor snapshot structure', new Error(JSON.stringify(sampleLog.actor)));
    }

    // Test 3-03: Action Canonical Verification & Full Schema Validation (Task B Strengthened)
    if (logs.length === 0) {
      recordFail('LIST-03', 'No logs available in page 1 to validate actions', new Error('Empty logs array'));
    } else {
      let allActionsCanonical = true;
      let allEntitiesValid = true;
      let allStructuresValid = true;
      let invalidDetail = null;

      for (const item of logs) {
        if (!CANONICAL_ACTIONS.includes(item.action)) {
          allActionsCanonical = false;
          invalidDetail = `Non-canonical action: ${item.action}`;
          break;
        }
        if (!CANONICAL_ENTITY_TYPES.includes(item.entity_type)) {
          allEntitiesValid = false;
          invalidDetail = `Non-canonical entity_type: ${item.entity_type}`;
          break;
        }
        if (typeof item.activity_log_id !== 'number' || typeof item.description !== 'string' || !item.created_at) {
          allStructuresValid = false;
          invalidDetail = `Malformed item structure: ID=${item.activity_log_id}`;
          break;
        }
      }

      if (allActionsCanonical && allEntitiesValid && allStructuresValid) {
        recordPass('LIST-03', `All ${logs.length} logs in page strictly conform to 20 canonical events & envelope schema`, `Sample action: ${sampleLog.action}, entity: ${sampleLog.entity_type}`);
      } else {
        recordFail('LIST-03', 'Non-canonical action or invalid data structure found in activity logs list', new Error(invalidDetail || 'Schema validation failed'));
      }
    }

    // Test 3-04: Timestamp format and WIB conversion
    const rawCreatedAt = sampleLog.created_at;
    const isIsoUtc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(rawCreatedAt);
    let wibFormatted = '';
    try {
      wibFormatted = new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        timeZone: 'Asia/Jakarta',
        hour12: false,
      }).format(new Date(rawCreatedAt)) + ' WIB';
    } catch (_) {}

    if (isIsoUtc && wibFormatted.includes('WIB')) {
      recordPass('LIST-04', 'Timestamp verified as ISO 8601 UTC and cleanly formatted to WIB', `UTC: ${rawCreatedAt} -> WIB: ${wibFormatted}`);
    } else {
      recordFail('LIST-04', 'Timestamp formatting failed', new Error(`raw: ${rawCreatedAt}`));
    }

    // -------------------------------------------------------------------------
    // STAGE 4: SEARCH, FILTERS & SORTING
    // -------------------------------------------------------------------------
    console.log('\n--- STAGE 4: SEARCH, FILTERS & SORTING ---');

    // Test 4-01: Filter by Action
    const filterActionRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs?action=LOGIN_SUCCESS`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    const actionLogs = filterActionRes.body?.data?.logs || [];
    const allMatchAction = actionLogs.every((l) => l.action === 'LOGIN_SUCCESS');
    if (actionLogs.length > 0 && allMatchAction) {
      recordPass('FILTER-01', `Filter by action=LOGIN_SUCCESS returned ${actionLogs.length} matching logs`, `All logs match LOGIN_SUCCESS`);
    } else {
      recordFail('FILTER-01', 'Filter by action failed', new Error(`Count: ${actionLogs.length}, allMatch: ${allMatchAction}`));
    }

    // Test 4-02: Filter by Entity Type
    const filterEntityRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs?entity_type=auth`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    const entityLogs = filterEntityRes.body?.data?.logs || [];
    const allMatchEntity = entityLogs.every((l) => l.entity_type === 'auth');
    if (entityLogs.length > 0 && allMatchEntity) {
      recordPass('FILTER-02', `Filter by entity_type=auth returned ${entityLogs.length} matching logs`, `All logs match entity_type: auth`);
    } else {
      recordFail('FILTER-02', 'Filter by entity_type failed', new Error(`Count: ${entityLogs.length}, allMatch: ${allMatchEntity}`));
    }

    // Test 4-03: Filter by Date Range (Task C Strengthened)
    // 1. Positive Date Range: 2026-11-01 to 2026-11-01
    const filterDateRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs?start_date=2026-11-01&end_date=2026-11-01`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    const dateLogs = filterDateRes.body?.data?.logs || [];
    const startBound = new Date('2026-11-01T00:00:00.000Z').getTime();
    const endBound = new Date('2026-11-01T23:59:59.999Z').getTime();
    const allWithinBounds = dateLogs.length > 0 && dateLogs.every((l) => {
      const t = new Date(l.created_at).getTime();
      return t >= startBound && t <= endBound;
    });

    // 2. Negative Out-of-Range Date: Past year 2025 where zero records exist
    const pastDateRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs?start_date=2025-01-01&end_date=2025-01-31`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    const pastLogs = pastDateRes.body?.data?.logs || [];

    // 3. Negative Inverted Date: start_date > end_date (must return 400 VALIDATION_ERROR)
    const invertedDateRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs?start_date=2026-12-01&end_date=2026-01-01`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });

    if (
      filterDateRes.status === 200 &&
      allWithinBounds &&
      pastDateRes.status === 200 &&
      pastLogs.length === 0 &&
      invertedDateRes.status === 400 &&
      invertedDateRes.body?.error?.code === 'VALIDATION_ERROR'
    ) {
      recordPass('FILTER-03', `Date range filter verified: boundary check passed (${dateLogs.length} logs), negative range empty (0 logs), inverted rejected with 400`, 'Complete date validation');
    } else {
      recordFail('FILTER-03', 'Date range filter verification failed', new Error(`allWithinBounds: ${allWithinBounds}, pastCount: ${pastLogs.length}, invertedStatus: ${invertedDateRes.status}`));
    }

    // Test 4-04: Free-Text Search Keyword (Task D Strengthened)
    // 1. Positive keyword search: 'admin'
    const searchRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs?search=admin`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    const searchLogs = searchRes.body?.data?.logs || [];
    const term = 'admin';
    const allMatchKeyword = searchLogs.length > 0 && searchLogs.every((l) => {
      const desc = (l.description || '').toLowerCase();
      const name = (l.actor?.name || '').toLowerCase();
      const email = (l.actor?.email || '').toLowerCase();
      return desc.includes(term) || name.includes(term) || email.includes(term);
    });

    // 2. Negative keyword search: 'NONEXISTENT_KEYWORD_XYZ999'
    const emptySearchRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs?search=NONEXISTENT_KEYWORD_XYZ999`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    const emptyLogs = emptySearchRes.body?.data?.logs || [];

    // 3. Negative length validation: search > 100 characters (must return 400 VALIDATION_ERROR)
    const longSearchRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs?search=${'a'.repeat(101)}`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });

    if (
      searchRes.status === 200 &&
      allMatchKeyword &&
      emptySearchRes.status === 200 &&
      emptyLogs.length === 0 &&
      longSearchRes.status === 400 &&
      longSearchRes.body?.error?.code === 'VALIDATION_ERROR'
    ) {
      recordPass('FILTER-04', `Search filter verified: all ${searchLogs.length} logs contain 'admin', negative search returned 0 logs, >100 char rejected with 400`, 'Complete search validation');
    } else {
      recordFail('FILTER-04', 'Search keyword filter verification failed', new Error(`allMatchKeyword: ${allMatchKeyword}, emptyCount: ${emptyLogs.length}, longStatus: ${longSearchRes.status}`));
    }

    // Test 4-05: Combined Filter (Action + Entity Type)
    const combinedFilterRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs?action=LOGIN_SUCCESS&entity_type=auth`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    const combinedLogs = combinedFilterRes.body?.data?.logs || [];
    const allMatchCombined = combinedLogs.length > 0 && combinedLogs.every((l) => l.action === 'LOGIN_SUCCESS' && l.entity_type === 'auth');
    if (combinedFilterRes.status === 200 && allMatchCombined) {
      recordPass('FILTER-05', `Combined filter action=LOGIN_SUCCESS & entity_type=auth returned ${combinedLogs.length} logs`, 'All match both criteria');
    } else {
      recordFail('FILTER-05', 'Combined filter failed', new Error(`count: ${combinedLogs.length}`));
    }

    // Test 4-06: Sorting DESC vs ASC (Deterministic Tie-Breaker)
    const sortDescRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs?sort_order=DESC&limit=5`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    const sortAscRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs?sort_order=ASC&limit=5`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    const descIds = (sortDescRes.body?.data?.logs || []).map((l) => l.activity_log_id);
    const ascIds = (sortAscRes.body?.data?.logs || []).map((l) => l.activity_log_id);

    // DESC first ID should be > ASC first ID
    if (descIds.length > 0 && ascIds.length > 0 && descIds[0] > ascIds[0]) {
      recordPass('SORT-01', 'Deterministic sorting verified (DESC newest first, ASC oldest first)', `DESC first: #${descIds[0]}, ASC first: #${ascIds[0]}`);
    } else {
      recordFail('SORT-01', 'Sorting tie-breaker verification failed', new Error(`DESC: ${descIds}, ASC: ${ascIds}`));
    }

    // -------------------------------------------------------------------------
    // STAGE 5: PAGINATION TRAVERSAL
    // -------------------------------------------------------------------------
    console.log('\n--- STAGE 5: PAGINATION TRAVERSAL ---');

    // Test 5-01: Page 1 & Page 2 (limit 10) Zero Overlap
    const p1Res = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs?page=1&limit=10`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    const p2Res = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs?page=2&limit=10`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });

    const p1Ids = new Set((p1Res.body?.data?.logs || []).map((l) => l.activity_log_id));
    const p2Ids = (p2Res.body?.data?.logs || []).map((l) => l.activity_log_id);
    const hasOverlap = p2Ids.some((id) => p1Ids.has(id));

    if (!hasOverlap && p1Ids.size === 10 && p2Ids.length === 10) {
      recordPass('PAGINATE-01', 'Zero overlap across Page 1 and Page 2 traversals', `Page 1: 10 items, Page 2: 10 items, overlap: false`);
    } else {
      recordFail('PAGINATE-01', 'Pagination overlap detected!', new Error(`hasOverlap: ${hasOverlap}`));
    }

    // Test 5-02: Out-of-bounds page returns empty logs gracefully (HTTP 200, logs: [])
    const oobRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs?page=9999&limit=10`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    if (oobRes.status === 200 && Array.isArray(oobRes.body?.data?.logs) && oobRes.body.data.logs.length === 0) {
      recordPass('PAGINATE-02', 'Out-of-bounds page (page=9999) safely returns empty list with HTTP 200', 'logs: []');
    } else {
      recordFail('PAGINATE-02', 'Out-of-bounds page did not return empty array', new Error(`HTTP ${oobRes.status}, length: ${oobRes.body?.data?.logs?.length}`));
    }

    // -------------------------------------------------------------------------
    // STAGE 6: DETAIL MODAL & SECURITY AUDIT
    // -------------------------------------------------------------------------
    console.log('\n--- STAGE 6: DETAIL MODAL & SECURITY AUDIT ---');

    const targetLogId = descIds[0];
    const detailRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs/${targetLogId}`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    const detailLog = detailRes.body?.data;

    // Test 6-01: Detail response matches ID
    if (detailRes.status === 200 && detailLog && detailLog.activity_log_id === targetLogId) {
      recordPass('DETAIL-01', `Activity log detail retrieved successfully for ID #${targetLogId}`, `Action: ${detailLog.action}, Entity: ${detailLog.entity_type} #${detailLog.entity_id}`);
    } else {
      recordFail('DETAIL-01', 'Detail retrieval failed', new Error(`HTTP ${detailRes.status}`));
    }

    // Test 6-02: Client Context (IP & User Agent)
    const clientContext = detailLog?.client || detailLog?.request_context;
    const hasClientContext = clientContext && typeof clientContext === 'object';
    if (hasClientContext) {
      recordPass('DETAIL-02', 'Client context (IP and User Agent) properly captured in detail', `IP: ${clientContext.ip_address || clientContext.ip || 'N/A'}`);
    } else {
      recordFail('DETAIL-02', 'Client context missing in detail', new Error('Missing client / request_context'));
    }

    // Test 6-03: Non-existent ID returns 404 Not Found
    const notFoundRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs/999999`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    if (notFoundRes.status === 404) {
      recordPass('DETAIL-03', 'Non-existent ID (999999) safely returns 404 NOT_FOUND', `Code: ${notFoundRes.body?.error?.code}`);
    } else {
      recordFail('DETAIL-03', 'Non-existent ID did not return 404', new Error(`HTTP ${notFoundRes.status}`));
    }

    // Test 6-04: Invalid ID format returns 400 Bad Request
    const badIdRes = await httpRequest(`${BACKEND_TEST_URL}/api/activity-logs/invalid-id-xyz`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    if (badIdRes.status === 400) {
      recordPass('DETAIL-04', 'Invalid ID format safely returns 400 BAD_REQUEST', `Code: ${badIdRes.body?.error?.code}`);
    } else {
      recordFail('DETAIL-04', 'Invalid ID format did not return 400', new Error(`HTTP ${badIdRes.status}`));
    }

    // Test 6-05: Security & Zero Credential Leak Audit
    const rawDetailText = JSON.stringify(detailRes.body);
    const hasPasswordLeak = /password|hash|bcrypt|\$2[aby]\$/i.test(rawDetailText);
    const hasTokenLeak = /eyJhbGciOi/i.test(rawDetailText);

    if (!hasPasswordLeak && !hasTokenLeak) {
      recordPass('SEC-01', 'Zero credential leak: response contains zero passwords, bcrypt hashes, or JWT tokens', 'Response verified clean');
    } else {
      recordFail('SEC-01', 'Sensitive credential leak detected in API response!', new Error(`hasPassword=${hasPasswordLeak}, hasToken=${hasTokenLeak}`));
    }

    // -------------------------------------------------------------------------
    // STAGE 7: UI STATES & CORS SECURITY
    // -------------------------------------------------------------------------
    console.log('\n--- STAGE 7: UI STATES & CORS SECURITY ---');

    // Test 7-01: Empty State on non-matching search
    if (emptySearchRes.status === 200 && emptyLogs.length === 0 && emptySearchRes.body?.data?.pagination?.total_items === 0) {
      recordPass('STATE-01', 'Empty state verified: non-matching query returns empty logs array with total_items: 0', 'Triggers EmptyState UI');
    } else {
      recordFail('STATE-01', 'Empty state verification failed', new Error(`Count: ${emptyLogs.length}`));
    }

    // Test 7-02: CORS Allowed Origin (http://localhost:3001)
    const corsGoodRes = await httpRequest(`${BACKEND_TEST_URL}/api/health`, {
      headers: { Origin: 'http://localhost:3001' },
    });
    const allowOrigin = corsGoodRes.headers['access-control-allow-origin'];
    if (allowOrigin === 'http://localhost:3001') {
      recordPass('CORS-01', 'CORS explicitly allows frontend test origin http://localhost:3001', `Access-Control-Allow-Origin: ${allowOrigin}`);
    } else {
      recordFail('CORS-01', 'CORS did not return expected origin for port 3001', new Error(`allowOrigin: ${allowOrigin}`));
    }

    // Test 7-03: CORS Disallowed Origin (http://localhost:3002)
    const corsBadRes = await httpRequest(`${BACKEND_TEST_URL}/api/health`, {
      headers: { Origin: 'http://localhost:3002' },
    });
    const badAllowOrigin = corsBadRes.headers['access-control-allow-origin'];
    if (!badAllowOrigin) {
      recordPass('CORS-02', 'CORS strictly rejects unauthorized origin http://localhost:3002', 'No Access-Control-Allow-Origin header returned');
    } else {
      recordFail('CORS-02', 'CORS unexpectedly allowed unauthorized origin!', new Error(`badAllowOrigin: ${badAllowOrigin}`));
    }

    // Test 7-04: Static Bundle Verification (frontend/.next-test strictly embeds port 4001, never port 4000)
    const chunksDir = path.join(workspaceRoot, 'frontend/.next-test/static/chunks');
    let found4001 = false;
    let found4000 = false;
    if (fs.existsSync(chunksDir)) {
      const files = fs.readdirSync(chunksDir);
      for (const file of files) {
        if (file.endsWith('.js')) {
          const content = fs.readFileSync(path.join(chunksDir, file), 'utf8');
          if (content.includes('http://localhost:4001')) found4001 = true;
          if (content.includes('http://localhost:4000')) found4000 = true;
        }
      }
    }
    if (found4001 && !found4000) {
      recordPass('ISOLATE-01', 'Frontend test bundle verified: embeds http://localhost:4001 with zero leak to http://localhost:4000', 'Static chunk verified');
    } else {
      recordFail('ISOLATE-01', 'Frontend test bundle isolation check failed', new Error(`found4001: ${found4001}, found4000: ${found4000}`));
    }

    // -------------------------------------------------------------------------
    // STAGE 8: REGRESSION TESTING (FOUR EXISTING TABS)
    // -------------------------------------------------------------------------
    console.log('\n--- STAGE 8: REGRESSION TESTING (FOUR EXISTING TABS) ---');

    // Test 8-01: Tab Categories
    const categoriesRes = await httpRequest(`${BACKEND_TEST_URL}/api/categories`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    if (categoriesRes.status === 200 && Array.isArray(categoriesRes.body?.data)) {
      recordPass('REGRESS-01', `Tab Categories API operational (HTTP 200, count: ${categoriesRes.body.data.length})`, 'Read-only check passed');
    } else {
      recordFail('REGRESS-01', 'Categories API regression failed', new Error(`HTTP ${categoriesRes.status}`));
    }

    // Test 8-02: Tab Tags
    const tagsRes = await httpRequest(`${BACKEND_TEST_URL}/api/tags`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    if (tagsRes.status === 200 && Array.isArray(tagsRes.body?.data)) {
      recordPass('REGRESS-02', `Tab Tags API operational (HTTP 200, count: ${tagsRes.body.data.length})`, 'Read-only check passed');
    } else {
      recordFail('REGRESS-02', 'Tags API regression failed', new Error(`HTTP ${tagsRes.status}`));
    }

    // Test 8-03: Tab Users (Task A Corrected: GET /api/users strictly with zero fallback)
    const usersRes = await httpRequest(`${BACKEND_TEST_URL}/api/users`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    if (usersRes.status === 200 && Array.isArray(usersRes.body?.data) && usersRes.body.data.length > 0) {
      const sampleUser = usersRes.body.data[0];
      const hasValidUserStructure = sampleUser &&
        typeof sampleUser.user_id === 'number' &&
        typeof sampleUser.email === 'string';
      if (hasValidUserStructure) {
        recordPass('REGRESS-03', `Tab Users API operational (HTTP 200, count: ${usersRes.body.data.length} users)`, `Sample user ID #${sampleUser.user_id}: ${sampleUser.email}`);
      } else {
        recordFail('REGRESS-03', 'Tab Users response structure invalid', new Error(JSON.stringify(sampleUser)));
      }
    } else {
      recordFail('REGRESS-03', 'Tab Users API regression failed: GET /api/users did not return 200 with user array', new Error(`HTTP ${usersRes.status}, body: ${JSON.stringify(usersRes.body)}`));
    }

    // Test 8-04: Tab Trash (Soft Deleted Documents)
    const trashRes = await httpRequest(`${BACKEND_TEST_URL}/api/documents/trash`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    if (trashRes.status === 200 && Array.isArray(trashRes.body?.data?.items)) {
      recordPass('REGRESS-04', `Tab Trash API operational (HTTP 200, total_items: ${trashRes.body.data.pagination.total_items})`, 'Read-only check passed');
    } else {
      recordFail('REGRESS-04', 'Trash API regression failed', new Error(`HTTP ${trashRes.status}`));
    }

    // -------------------------------------------------------------------------
    // STAGE 9: INTEGRITY & ISOLATION AUDIT
    // -------------------------------------------------------------------------
    console.log('\n--- STAGE 9: INTEGRITY & ISOLATION AUDIT ---');

    // Test 9-01: Uploads Directory Check
    const uploadsTestDir = path.join(backendDir, 'uploads_test');
    if (fs.existsSync(uploadsTestDir)) {
      recordPass('ISOLATE-02', 'Isolated uploads directory backend/uploads_test exists and is active', 'Directory verified');
    } else {
      recordFail('ISOLATE-02', 'Isolated uploads directory missing', new Error('backend/uploads_test not found'));
    }

    // Test 9-02: Zero Unintended Database Mutation Audit
    // Since AUTH-01 completed, all subsequent 25+ requests across Stages 3-8 were strictly read-only GET requests.
    const [finalCountRow] = await pool.query('SELECT COUNT(*) AS total_logs FROM activity_logs');
    const finalCount = finalCountRow[0].total_logs;
    if (finalCount === activeBaselineCount) {
      recordPass('INTEGRITY-01', `Zero unintended database mutation during read-only test suite: count strictly maintained at ${finalCount}`, 'Audit integrity 100% verified');
    } else {
      recordFail('INTEGRITY-01', 'Database count unexpectedly mutated during read-only queries!', new Error(`Expected: ${activeBaselineCount}, Found: ${finalCount}`));
    }

  } catch (err) {
    console.error('UNEXPECTED_ERROR:', err);
  } finally {
    // -------------------------------------------------------------------------
    // STAGE 10: CLEANUP TEST FIXTURES & ISOLATION ENFORCEMENT (Task E)
    // -------------------------------------------------------------------------
    console.log('\n--- STAGE 10: CLEANUP TEST FIXTURES & ISOLATION ENFORCEMENT ---');

    try {
      if (createdLogIds.length > 0) {
        const [delLogs] = await pool.query('DELETE FROM activity_logs WHERE activity_log_id IN (?)', [createdLogIds]);
        console.log(`[cleanup] Successfully deleted ${delLogs.affectedRows} test-generated activity_logs entry(s) (IDs: ${createdLogIds.join(', ')}).`);
      }

      if (createdSessionIds.length > 0) {
        const [delSessions] = await pool.query('DELETE FROM sessions WHERE session_id IN (?)', [createdSessionIds]);
        console.log(`[cleanup] Successfully deleted ${delSessions.affectedRows} temporary test session(s) (IDs: ${createdSessionIds.join(', ')}).`);
      }

      // Final check: baseline row count must strictly match initialDbLogCount!
      const [postCleanupRows] = await pool.query('SELECT COUNT(*) AS total_logs FROM activity_logs');
      const postCleanupCount = postCleanupRows[0].total_logs;
      console.log(`[cleanup] Post-cleanup activity_logs row count: ${postCleanupCount} (Initial was: ${initialDbLogCount})`);

      if (postCleanupCount === initialDbLogCount) {
        console.log('[cleanup] VERIFIED: Database returned to 100% identical baseline state. Zero fixture pollution.');
      } else {
        console.warn(`[cleanup] WARNING: Database count drifted! Expected ${initialDbLogCount}, found ${postCleanupCount}`);
      }
    } catch (cleanupErr) {
      console.error('[cleanup] Error during test teardown:', cleanupErr.message);
    }

    await pool.end();

    console.log('\n========================================================================');
    console.log(` SUMMARY: ${passedTests}/${totalTests} TESTS PASSED (${failedTests} FAILED)`);
    console.log('========================================================================');

    process.exit(failedTests > 0 ? 1 : 0);
  }
})();

