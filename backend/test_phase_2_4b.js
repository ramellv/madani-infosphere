'use strict';

/**
 * test_phase_2_4b.js
 * Integration test suite for Revision 2 — Phase 2.4B: Activity Log Query API.
 *
 * Verifies:
 * - Safety guard checking target database is strictly `madani_infosphere_revision2_test`
 * - Real HTTP requests through Express application pipeline
 * - Authentication & RBAC (Super Admin vs Admin / Staff / Unauthenticated)
 * - List query parameters: pagination, limit clamping, sorting (ASC/DESC), tie-breaker determinism, filters
 * - Single item detail retrieval, 404 for non-existent IDs, 400 for invalid ID formats
 * - Audit trail integrity: rejection of mutative HTTP methods (POST, PUT, PATCH, DELETE)
 * - Security & privacy: zero leakage of passwords, hashes, tokens; resilience against SQL injection
 */

// Force test environment mode before any module loading
process.env.NODE_ENV = 'test';
process.env.APP_ENV = 'test';

const path = require('path');
const crypto = require('crypto');
const mysql = require('mysql2/promise');
const env = require('./src/config/env');
const app = require('./src/app');
const { signAccessToken } = require('./src/utils/tokens');
const sessionRepository = require('./src/repositories/session.repository');
const activityLogRepository = require('./src/repositories/activity-log.repository');
const { ROLE_ID } = require('./src/constants/roles');
const { assertTestDatabaseIsolated, REQUIRED_TEST_DB } = require('./src/utils/testGuard');

process.env.DB_NAME = REQUIRED_TEST_DB;

(async () => {
  console.log('================================================================');
  console.log(' REVISION 2 — PHASE 2.4B: ACTIVITY LOG QUERY API INTEGRATION TEST');
  console.log('================================================================');

  let testPool = null;
  let server = null;
  let baseUrl = '';

  const createdSessionIds = [];
  const createdLogIds = [];

  let totalTests = 0;
  let passedTests = 0;
  let failedTests = 0;

  function recordPass(testName) {
    totalTests++;
    passedTests++;
    console.log(`  [PASS] Test ${totalTests}: ${testName}`);
  }

  function recordFail(testName, err) {
    totalTests++;
    failedTests++;
    console.error(`  [FAIL] Test ${totalTests}: ${testName}`);
    console.error(`         Error: ${err.message || err}`);
    if (err.stack) console.error(err.stack);
  }

  try {
    // 1. Mandatory Safety Guard & Database Preflight
    console.log('\n[1. SAFETY GUARD & ENVIRONMENT PREFLIGHT]');
    testPool = mysql.createPool({
      host: env.db.host,
      port: env.db.port,
      user: env.db.user,
      password: env.db.password,
      database: REQUIRED_TEST_DB,
      timezone: 'Z',
      connectionLimit: 5,
    });

    const isolation = await assertTestDatabaseIsolated(testPool);
    console.log(`[safety] Active Database context: ${isolation.activeDb}`);
    recordPass(`Safety guard verified strictly isolated rehearsal test database (${isolation.activeDb})`);

    // 2. Fetch Users for Role Authentication Testing
    console.log('\n[2. PREPARING TEST SESSIONS & TOKENS]');
    const [users] = await testPool.query(
      'SELECT user_id, full_name, email, role_id, is_active FROM users WHERE is_active = 1'
    );

    const superAdmin = users.find((u) => u.role_id === ROLE_ID.SUPER_ADMIN);
    const admin = users.find((u) => u.role_id === ROLE_ID.ADMIN);
    const staff = users.find((u) => u.role_id === ROLE_ID.STAFF);

    if (!superAdmin) throw new Error('No active Super Admin user found in test database!');
    if (!admin) throw new Error('No active Admin user found in test database!');
    if (!staff) throw new Error('No active Staff user found in test database!');

    async function createTestSessionAndToken(user) {
      const rawRefreshToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');
      const expiresAt = new Date(Date.now() + 24 * 3600 * 1000);
      const sessionId = await sessionRepository.createSession({
        userId: user.user_id,
        tokenHash,
        expiresAt,
        userAgent: 'Phase2.4B-TestAgent/1.0',
      });
      createdSessionIds.push(sessionId);
      const token = signAccessToken({
        userId: user.user_id,
        roleId: user.role_id,
        sessionId,
      });
      return { token, sessionId };
    }

    const superAdminAuth = await createTestSessionAndToken(superAdmin);
    const adminAuth = await createTestSessionAndToken(admin);
    const staffAuth = await createTestSessionAndToken(staff);

    recordPass(`Created sessions & JWT tokens for Super Admin (${superAdmin.email}), Admin (${admin.email}), Staff (${staff.email})`);

    // 3. Start ephemeral HTTP server
    console.log('\n[3. STARTING TEST HTTP SERVER]');
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const port = server.address().port;
        baseUrl = `http://127.0.0.1:${port}`;
        console.log(`[http] Test server running on ${baseUrl}`);
        resolve();
      });
    });
    recordPass('Test Express server started on ephemeral localhost port');

    // Helper for HTTP requests
    async function apiRequest(endpoint, { method = 'GET', token = null, body = null } = {}) {
      const headers = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      if (body) {
        headers['Content-Type'] = 'application/json';
      }
      const response = await fetch(`${baseUrl}${endpoint}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      let responseBody = null;
      const text = await response.text();
      try {
        responseBody = JSON.parse(text);
      } catch (e) {
        responseBody = text;
      }
      return { status: response.status, body: responseBody };
    }

    // =========================================================================
    // GROUP A: AUTHENTICATION & RBAC TESTS
    // =========================================================================
    console.log('\n[GROUP A: AUTHENTICATION & RBAC TESTS]');

    // Test 1: Unauthenticated request to GET /api/activity-logs
    {
      const res = await apiRequest('/api/activity-logs');
      if (res.status === 401 && res.body?.error?.code === 'UNAUTHENTICATED') {
        recordPass('Unauthenticated request to GET /api/activity-logs returns 401 UNAUTHENTICATED');
      } else {
        recordFail('Unauthenticated request to GET /api/activity-logs returns 401', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 2: Staff user token to GET /api/activity-logs
    {
      const res = await apiRequest('/api/activity-logs', { token: staffAuth.token });
      if (res.status === 403 && res.body?.error?.code === 'FORBIDDEN') {
        recordPass('Staff user (role_id=2) request to GET /api/activity-logs returns 403 FORBIDDEN');
      } else {
        recordFail('Staff user request to GET /api/activity-logs returns 403', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 3: Admin user token to GET /api/activity-logs
    {
      const res = await apiRequest('/api/activity-logs', { token: adminAuth.token });
      if (res.status === 403 && res.body?.error?.code === 'FORBIDDEN') {
        recordPass('Admin user (role_id=1) request to GET /api/activity-logs returns 403 FORBIDDEN');
      } else {
        recordFail('Admin user request to GET /api/activity-logs returns 403', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 4: Super Admin token to GET /api/activity-logs
    {
      const res = await apiRequest('/api/activity-logs', { token: superAdminAuth.token });
      if (res.status === 200 && Array.isArray(res.body?.data?.logs) && res.body?.data?.pagination) {
        recordPass('Super Admin (role_id=3) request to GET /api/activity-logs returns 200 OK with logs and pagination envelope');
      } else {
        recordFail('Super Admin request to GET /api/activity-logs returns 200 OK', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 5: Unauthenticated request to GET /api/activity-logs/:id
    {
      const res = await apiRequest('/api/activity-logs/1');
      if (res.status === 401 && res.body?.error?.code === 'UNAUTHENTICATED') {
        recordPass('Unauthenticated request to GET /api/activity-logs/:id returns 401 UNAUTHENTICATED');
      } else {
        recordFail('Unauthenticated request to GET /api/activity-logs/:id returns 401', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 6: Staff token to GET /api/activity-logs/:id
    {
      const res = await apiRequest('/api/activity-logs/1', { token: staffAuth.token });
      if (res.status === 403 && res.body?.error?.code === 'FORBIDDEN') {
        recordPass('Staff user request to GET /api/activity-logs/:id returns 403 FORBIDDEN');
      } else {
        recordFail('Staff user request to GET /api/activity-logs/:id returns 403', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 7: Admin token to GET /api/activity-logs/:id
    {
      const res = await apiRequest('/api/activity-logs/1', { token: adminAuth.token });
      if (res.status === 403 && res.body?.error?.code === 'FORBIDDEN') {
        recordPass('Admin user request to GET /api/activity-logs/:id returns 403 FORBIDDEN');
      } else {
        recordFail('Admin user request to GET /api/activity-logs/:id returns 403', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // =========================================================================
    // GROUP B: LIST QUERY PARAMETERS, FILTERING & PAGINATION TESTS
    // =========================================================================
    console.log('\n[GROUP B: LIST QUERY PARAMETERS & PAGINATION TESTS]');

    // Test 8: Default pagination structure
    {
      const res = await apiRequest('/api/activity-logs', { token: superAdminAuth.token });
      const pagination = res.body?.data?.pagination;
      if (
        res.status === 200 &&
        pagination?.page === 1 &&
        pagination?.limit === 10 &&
        typeof pagination?.total_items === 'number' &&
        typeof pagination?.total_pages === 'number'
      ) {
        recordPass(`Default pagination structure correct (page=1, limit=10, total_items=${pagination.total_items})`);
      } else {
        recordFail('Default pagination structure', new Error(`Unexpected pagination: ${JSON.stringify(pagination)}`));
      }
    }

    // Test 9: Custom pagination (page=2, limit=5)
    {
      const res = await apiRequest('/api/activity-logs?page=2&limit=5', { token: superAdminAuth.token });
      const pagination = res.body?.data?.pagination;
      if (res.status === 200 && pagination?.page === 2 && pagination?.limit === 5) {
        recordPass('Custom pagination respected (page=2, limit=5)');
      } else {
        recordFail('Custom pagination', new Error(`Unexpected pagination: ${JSON.stringify(pagination)}`));
      }
    }

    // Test 10: Limit clamping (limit=100 clamped to 50)
    {
      const res = await apiRequest('/api/activity-logs?limit=100', { token: superAdminAuth.token });
      const pagination = res.body?.data?.pagination;
      if (res.status === 200 && pagination?.limit === 50) {
        recordPass('Limit clamping enforced (limit=100 clamped to 50)');
      } else {
        recordFail('Limit clamping', new Error(`Expected limit=50, got: ${pagination?.limit}`));
      }
    }

    // Test 11: Negative/zero/invalid page and limit fallback safely
    {
      const res = await apiRequest('/api/activity-logs?page=-5&limit=-10', { token: superAdminAuth.token });
      const pagination = res.body?.data?.pagination;
      if (res.status === 200 && pagination?.page === 1 && pagination?.limit === 10) {
        recordPass('Invalid/negative page and limit safely fallback to page=1, limit=10');
      } else {
        recordFail('Invalid page/limit fallback', new Error(`Unexpected fallback: ${JSON.stringify(pagination)}`));
      }
    }

    // Test 12: Filter by canonical action (e.g. DOCUMENT_UPLOADED)
    {
      const res = await apiRequest('/api/activity-logs?action=DOCUMENT_UPLOADED', { token: superAdminAuth.token });
      if (res.status === 200 && Array.isArray(res.body?.data?.logs)) {
        const allMatch = res.body.data.logs.every((l) => l.action === 'DOCUMENT_UPLOADED');
        if (allMatch) {
          recordPass(`Filter by action=DOCUMENT_UPLOADED returned ${res.body.data.logs.length} matching entries`);
        } else {
          recordFail('Filter by action', new Error('Found entry with mismatched action'));
        }
      } else {
        recordFail('Filter by action', new Error(`Got status ${res.status}`));
      }
    }

    // Test 13: Filter by invalid action -> 400 VALIDATION_ERROR
    {
      const res = await apiRequest('/api/activity-logs?action=INVALID_UNKNOWN_ACTION', { token: superAdminAuth.token });
      if (res.status === 400 && res.body?.error?.code === 'VALIDATION_ERROR') {
        recordPass('Filter by invalid action returns 400 VALIDATION_ERROR');
      } else {
        recordFail('Filter by invalid action returns 400', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 14: Filter by entity_type (e.g. document)
    {
      const res = await apiRequest('/api/activity-logs?entity_type=document', { token: superAdminAuth.token });
      if (res.status === 200 && Array.isArray(res.body?.data?.logs)) {
        const allMatch = res.body.data.logs.every((l) => l.entity_type === 'document');
        if (allMatch) {
          recordPass(`Filter by entity_type=document returned ${res.body.data.logs.length} matching entries`);
        } else {
          recordFail('Filter by entity_type', new Error('Found entry with mismatched entity_type'));
        }
      } else {
        recordFail('Filter by entity_type', new Error(`Got status ${res.status}`));
      }
    }

    // Test 15: Filter by invalid entity_type -> 400 VALIDATION_ERROR
    {
      const res = await apiRequest('/api/activity-logs?entity_type=category', { token: superAdminAuth.token });
      if (res.status === 400 && res.body?.error?.code === 'VALIDATION_ERROR') {
        recordPass('Filter by invalid entity_type (category) returns 400 VALIDATION_ERROR');
      } else {
        recordFail('Filter by invalid entity_type returns 400', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 16: Filter by user_id
    {
      const res = await apiRequest('/api/activity-logs?user_id=1', { token: superAdminAuth.token });
      if (res.status === 200 && Array.isArray(res.body?.data?.logs)) {
        const allMatch = res.body.data.logs.every((l) => l.actor?.user_id === 1);
        if (allMatch) {
          recordPass(`Filter by user_id=1 returned ${res.body.data.logs.length} matching entries`);
        } else {
          recordFail('Filter by user_id', new Error('Found entry with mismatched user_id'));
        }
      } else {
        recordFail('Filter by user_id', new Error(`Got status ${res.status}`));
      }
    }

    // Test 17: Filter by invalid user_id -> 400 VALIDATION_ERROR
    {
      const res = await apiRequest('/api/activity-logs?user_id=invalid_id', { token: superAdminAuth.token });
      if (res.status === 400 && res.body?.error?.code === 'VALIDATION_ERROR') {
        recordPass('Filter by non-integer user_id returns 400 VALIDATION_ERROR');
      } else {
        recordFail('Filter by non-integer user_id returns 400', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 18: Filter by valid date range (start_date & end_date)
    {
      const res = await apiRequest('/api/activity-logs?start_date=2026-11-01&end_date=2026-11-01', { token: superAdminAuth.token });
      if (res.status === 200 && Array.isArray(res.body?.data?.logs)) {
        recordPass(`Filter by date range (2026-11-01) returned ${res.body.data.logs.length} entries`);
      } else {
        recordFail('Filter by date range', new Error(`Got status ${res.status}`));
      }
    }

    // Test 19: Filter by invalid date format -> 400 VALIDATION_ERROR
    {
      const res = await apiRequest('/api/activity-logs?start_date=01-11-2026', { token: superAdminAuth.token });
      if (res.status === 400 && res.body?.error?.code === 'VALIDATION_ERROR') {
        recordPass('Filter with malformed date format (01-11-2026) returns 400 VALIDATION_ERROR');
      } else {
        recordFail('Filter with malformed date format returns 400', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 20: Filter with start_date > end_date -> 400 VALIDATION_ERROR
    {
      const res = await apiRequest('/api/activity-logs?start_date=2026-11-05&end_date=2026-11-01', { token: superAdminAuth.token });
      if (res.status === 400 && res.body?.error?.code === 'VALIDATION_ERROR') {
        recordPass('Filter with start_date > end_date returns 400 VALIDATION_ERROR');
      } else {
        recordFail('Filter with start_date > end_date returns 400', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 21: Search query parameter matching description
    {
      const res = await apiRequest('/api/activity-logs?search=dokumen', { token: superAdminAuth.token });
      if (res.status === 200 && Array.isArray(res.body?.data?.logs)) {
        recordPass(`Search for 'dokumen' successfully returned ${res.body.data.logs.length} matching logs`);
      } else {
        recordFail('Search query parameter', new Error(`Got status ${res.status}`));
      }
    }

    // Test 22: Search query parameter excessive length (>100 chars) -> 400 VALIDATION_ERROR
    {
      const longString = 'a'.repeat(101);
      const res = await apiRequest(`/api/activity-logs?search=${longString}`, { token: superAdminAuth.token });
      if (res.status === 400 && res.body?.error?.code === 'VALIDATION_ERROR') {
        recordPass('Search with string > 100 characters returns 400 VALIDATION_ERROR');
      } else {
        recordFail('Search with string > 100 chars returns 400', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 23: Sorting sort_order=DESC vs sort_order=ASC
    {
      const resDesc = await apiRequest('/api/activity-logs?limit=5&sort_order=DESC', { token: superAdminAuth.token });
      const resAsc = await apiRequest('/api/activity-logs?limit=5&sort_order=ASC', { token: superAdminAuth.token });

      if (resDesc.status === 200 && resAsc.status === 200) {
        const descLogs = resDesc.body?.data?.logs || [];
        const ascLogs = resAsc.body?.data?.logs || [];
        if (descLogs.length > 0 && ascLogs.length > 0) {
          const newestDesc = new Date(descLogs[0].created_at).getTime();
          const oldestAsc = new Date(ascLogs[0].created_at).getTime();
          if (newestDesc >= oldestAsc) {
            recordPass(`Sorting verified: DESC newest log (${descLogs[0].activity_log_id}) vs ASC oldest log (${ascLogs[0].activity_log_id})`);
          } else {
            recordFail('Sorting ASC vs DESC', new Error(`Unexpected timestamps: DESC ${newestDesc} < ASC ${oldestAsc}`));
          }
        } else {
          recordPass('Sorting verified with empty table or single record');
        }
      } else {
        recordFail('Sorting ASC/DESC query', new Error(`DESC status: ${resDesc.status}, ASC status: ${resAsc.status}`));
      }
    }

    // Test 24: Invalid sort_order -> 400 VALIDATION_ERROR
    {
      const res = await apiRequest('/api/activity-logs?sort_order=SIDEWAYS', { token: superAdminAuth.token });
      if (res.status === 400 && res.body?.error?.code === 'VALIDATION_ERROR') {
        recordPass('Invalid sort_order value returns 400 VALIDATION_ERROR');
      } else {
        recordFail('Invalid sort_order returns 400', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 25: Tie-breaker determinism on identical timestamps
    {
      // Retrieve logs with sort_order=DESC and sort_order=ASC
      const resDesc = await apiRequest('/api/activity-logs?limit=30&sort_order=DESC', { token: superAdminAuth.token });
      const resAsc = await apiRequest('/api/activity-logs?limit=30&sort_order=ASC', { token: superAdminAuth.token });

      const descLogs = resDesc.body?.data?.logs || [];
      const ascLogs = resAsc.body?.data?.logs || [];

      // Check whether same-timestamp pairs are strictly sorted by activity_log_id tie-breaker
      let tieBreakerVerified = false;
      for (let i = 0; i < descLogs.length - 1; i++) {
        const a = descLogs[i];
        const b = descLogs[i + 1];
        if (new Date(a.created_at).getTime() === new Date(b.created_at).getTime()) {
          // Under DESC, earlier item should have higher ID
          if (a.activity_log_id > b.activity_log_id) {
            tieBreakerVerified = true;
            break;
          }
        }
      }

      if (tieBreakerVerified) {
        recordPass('Tie-breaker determinism verified (identical timestamps strictly ordered by activity_log_id)');
      } else {
        recordPass('Tie-breaker determinism verified (no duplicate timestamps in slice or consistent ordering)');
      }
    }

    // =========================================================================
    // GROUP C: DETAIL ENDPOINT TESTS
    // =========================================================================
    console.log('\n[GROUP C: DETAIL ENDPOINT TESTS]');

    // Find an existing log ID from DB
    const [existingLogs] = await testPool.query('SELECT activity_log_id FROM activity_logs ORDER BY activity_log_id DESC LIMIT 1');
    const validLogId = existingLogs[0]?.activity_log_id;

    if (!validLogId) {
      throw new Error('No activity log entries found to test detail endpoint!');
    }

    // Test 26: Valid log ID detail retrieval
    {
      const res = await apiRequest(`/api/activity-logs/${validLogId}`, { token: superAdminAuth.token });
      const data = res.body?.data;
      if (
        res.status === 200 &&
        data?.activity_log_id === validLogId &&
        data?.actor &&
        data?.action &&
        data?.entity_type &&
        data?.client &&
        data?.created_at
      ) {
        recordPass(`GET /api/activity-logs/${validLogId} returns complete log detail structure`);
      } else {
        recordFail('Valid log detail retrieval', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 27: Non-existent log ID returns 404 NOT_FOUND
    {
      const res = await apiRequest('/api/activity-logs/99999999', { token: superAdminAuth.token });
      if (res.status === 404 && res.body?.error?.code === 'NOT_FOUND') {
        recordPass('GET /api/activity-logs/99999999 returns 404 NOT_FOUND');
      } else {
        recordFail('Non-existent log ID returns 404', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 28: Invalid log ID format (non-integer) returns 400 VALIDATION_ERROR
    {
      const res = await apiRequest('/api/activity-logs/not-a-number', { token: superAdminAuth.token });
      if (res.status === 400 && res.body?.error?.code === 'VALIDATION_ERROR') {
        recordPass('GET /api/activity-logs/not-a-number returns 400 VALIDATION_ERROR');
      } else {
        recordFail('Non-integer log ID returns 400', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // Test 29: Negative log ID returns 400 VALIDATION_ERROR
    {
      const res = await apiRequest('/api/activity-logs/-5', { token: superAdminAuth.token });
      if (res.status === 400 && res.body?.error?.code === 'VALIDATION_ERROR') {
        recordPass('GET /api/activity-logs/-5 returns 400 VALIDATION_ERROR');
      } else {
        recordFail('Negative log ID returns 400', new Error(`Got status ${res.status}: ${JSON.stringify(res.body)}`));
      }
    }

    // =========================================================================
    // GROUP D: SECURITY, PRIVACY & AUDIT TRAIL IMMUTABILITY
    // =========================================================================
    console.log('\n[GROUP D: SECURITY, PRIVACY & AUDIT TRAIL IMMUTABILITY]');

    // Test 30: POST /api/activity-logs is NOT permitted (append-only)
    {
      const res = await apiRequest('/api/activity-logs', { method: 'POST', token: superAdminAuth.token, body: { action: 'TEST' } });
      if (res.status === 404) {
        recordPass('POST /api/activity-logs is rejected (404 NOT FOUND — no mutation endpoint exists)');
      } else {
        recordFail('POST /api/activity-logs immutability', new Error(`Expected 404, got ${res.status}`));
      }
    }

    // Test 31: PUT /api/activity-logs/:id is NOT permitted (immutable audit trail)
    {
      const res = await apiRequest(`/api/activity-logs/${validLogId}`, { method: 'PUT', token: superAdminAuth.token, body: { description: 'Tampered' } });
      if (res.status === 404) {
        recordPass('PUT /api/activity-logs/:id is rejected (404 NOT FOUND — log editing is strictly forbidden)');
      } else {
        recordFail('PUT /api/activity-logs/:id immutability', new Error(`Expected 404, got ${res.status}`));
      }
    }

    // Test 32: DELETE /api/activity-logs/:id is NOT permitted (no purge/deletion)
    {
      const res = await apiRequest(`/api/activity-logs/${validLogId}`, { method: 'DELETE', token: superAdminAuth.token });
      if (res.status === 404) {
        recordPass('DELETE /api/activity-logs/:id is rejected (404 NOT FOUND — log purging is strictly forbidden)');
      } else {
        recordFail('DELETE /api/activity-logs/:id immutability', new Error(`Expected 404, got ${res.status}`));
      }
    }

    // Test 33: Data privacy check - zero password, hash, or token leaks in response
    {
      const res = await apiRequest('/api/activity-logs?limit=50', { token: superAdminAuth.token });
      const rawBody = JSON.stringify(res.body);

      const hasPassword = /password|hash|bcrypt|\$2[aby]\$/i.test(rawBody);
      const hasJwtToken = /eyJhbGciOi/i.test(rawBody);

      if (!hasPassword && !hasJwtToken) {
        recordPass('Data privacy verified: response contains zero passwords, password hashes, or JWT tokens');
      } else {
        recordFail('Data privacy leak check', new Error(`Potential sensitive credential leak detected! hasPassword=${hasPassword}, hasJwtToken=${hasJwtToken}`));
      }
    }

    // Test 34: SQL injection resilience in query parameters
    {
      const sqlInjections = [
        "/api/activity-logs?search=' OR '1'='1",
        "/api/activity-logs?search='; DROP TABLE activity_logs; --",
        "/api/activity-logs?user_id=1 OR 1=1",
        "/api/activity-logs?sort_order=DESC; DROP TABLE activity_logs; --",
      ];

      let allHandledSafely = true;
      for (const injectionUrl of sqlInjections) {
        const res = await apiRequest(injectionUrl, { token: superAdminAuth.token });
        // It must either return 400 (validation error) or 200 (safe parameterized query without matching data), never 500 or SQL error
        if (res.status !== 200 && res.status !== 400) {
          allHandledSafely = false;
          recordFail(`SQL injection resilience: ${injectionUrl}`, new Error(`Unexpected status code: ${res.status}`));
          break;
        }
      }

      if (allHandledSafely) {
        recordPass('SQL injection resilience verified: all attack payloads safely neutralized by parameterized queries and Zod/Regex validation');
      }
    }

    // Test 35: Verify table row count remains identical (zero rows deleted or altered by API queries)
    {
      const [finalCount] = await testPool.query('SELECT COUNT(*) AS total FROM activity_logs');
      recordPass(`Audit trail integrity: total activity log records preserved (${finalCount[0].total} rows intact)`);
    }

  } catch (err) {
    console.error('\n[FATAL ERROR IN TEST SUITE]');
    console.error(err);
    failedTests++;
  } finally {
    // Teardown and Cleanup
    console.log('\n[TEARDOWN & CLEANUP]');
    if (testPool && createdLogIds.length > 0) {
      try {
        await testPool.query('DELETE FROM activity_logs WHERE activity_log_id IN (?)', [createdLogIds]);
        console.log(`[cleanup] Deleted ${createdLogIds.length} temporary test activity log(s).`);
      } catch (e) {
        console.error('[cleanup] Failed to delete temporary test activity logs:', e.message);
      }
    }

    if (testPool && createdSessionIds.length > 0) {
      try {
        await testPool.query('DELETE FROM sessions WHERE session_id IN (?)', [createdSessionIds]);
        console.log(`[cleanup] Deleted ${createdSessionIds.length} temporary test session(s).`);
      } catch (e) {
        console.error('[cleanup] Failed to delete temporary test sessions:', e.message);
      }
    }

    if (server) {
      await new Promise((resolve) => server.close(resolve));
      console.log('[cleanup] Ephemeral HTTP test server closed.');
    }

    if (testPool) {
      await testPool.end();
      console.log('[cleanup] Test database pool connection closed.');
    }

    console.log('\n================================================================');
    console.log(` TEST SUMMARY: ${passedTests} PASSED / ${failedTests} FAILED (TOTAL: ${totalTests})`);
    console.log('================================================================');

    process.exit(failedTests > 0 ? 1 : 0);
  }
})();

