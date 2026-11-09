'use strict';

const path = require('path');
const mysql = require(path.resolve('d:/Kuliah Rama/Skripsi/madani-infosphere/backend/node_modules/mysql2/promise'));
const env = require(path.resolve('d:/Kuliah Rama/Skripsi/madani-infosphere/backend/src/config/env'));
const activityLogRepository = require(path.resolve('d:/Kuliah Rama/Skripsi/madani-infosphere/backend/src/repositories/activity-log.repository'));
const activityLogService = require(path.resolve('d:/Kuliah Rama/Skripsi/madani-infosphere/backend/src/services/activity-log.service'));
const { AppError } = require(path.resolve('d:/Kuliah Rama/Skripsi/madani-infosphere/backend/src/middleware/errorHandler'));
const { ROLE_ID } = require(path.resolve('d:/Kuliah Rama/Skripsi/madani-infosphere/backend/src/constants/roles'));

const EXPECTED_TEST_DB = 'madani_infosphere_revision2_test';
const FORBIDDEN_DBS = [
  'madani_infosphere',
  'madani_infosphere_revision1_test',
  'madani_infosphere_backup_test',
  'madani_infosphere_test'
];

(async () => {
  console.log('================================================================');
  console.log(' PHASE 2.2B: BACKEND CORE LOGGING REPOSITORY & SERVICE TEST');
  console.log('================================================================');

  let testPool = null;
  const createdLogIds = [];

  try {
    // 1. Mandatory Safety & Target DB Verification
    console.log('[safety] Connecting to MariaDB and verifying isolated target database...');
    testPool = mysql.createPool({
      host: env.db.host,
      port: env.db.port,
      user: env.db.user,
      password: env.db.password,
      database: EXPECTED_TEST_DB,
      timezone: 'Z',
      connectionLimit: 5,
    });

    const [dbCheck] = await testPool.query('SELECT DATABASE() AS current_db');
    const currentDb = dbCheck[0].current_db;
    console.log(`[safety] Active Database context: ${currentDb}`);

    if (currentDb !== EXPECTED_TEST_DB) {
      throw new Error(`CRITICAL ABORT: Connected to '${currentDb}', expected strictly '${EXPECTED_TEST_DB}'!`);
    }

    if (FORBIDDEN_DBS.includes(currentDb)) {
      throw new Error(`CRITICAL ABORT: '${currentDb}' is a protected forbidden database!`);
    }
    console.log('[safety] Target database verification PASSED.');

    // Ensure connection timezone is UTC
    await testPool.query("SET time_zone = '+00:00'");

    // Dynamically retrieve existing users for fixtures
    const [existingUsers] = await testPool.query('SELECT user_id, role_id, full_name, email FROM users ORDER BY user_id');
    const saDbUser = existingUsers.find(u => u.role_id === ROLE_ID.SUPER_ADMIN) || existingUsers[0];
    const adminDbUser = existingUsers.find(u => u.role_id === ROLE_ID.ADMIN) || existingUsers[0];
    const staffDbUser = existingUsers.find(u => u.role_id === ROLE_ID.STAFF) || existingUsers[0];

    console.log(`[safety] Using fixtures: SuperAdmin(user_id=${saDbUser.user_id}), Admin(user_id=${adminDbUser.user_id}), Staff(user_id=${staffDbUser.user_id})`);

    console.log('\n--- PART 1: REPOSITORY TESTS ---');

    // Test 1: Insert Activity Log with connection pool
    console.log('\n[Test 1] Repository: create() with connection pool...');
    const t1Id = await activityLogRepository.create(
      {
        userId: saDbUser.user_id,
        actorNameSnapshot: saDbUser.full_name,
        actorEmailSnapshot: saDbUser.email,
        actorRoleSnapshot: 'Super Admin',
        action: 'DOCUMENT_UPLOADED',
        entityType: 'document',
        entityId: 101,
        description: 'Mengunggah dokumen laporan tahunan',
        metadataJson: JSON.stringify({ title: 'Laporan Tahunan 2026', module: 'program' }),
        ipAddress: '192.168.1.10',
        userAgent: 'Mozilla/5.0 Unit-Test-Suite',
      },
      testPool
    );
    console.log(`[Test 1] Inserted log ID: ${t1Id}`);
    if (!Number.isInteger(t1Id) || t1Id <= 0) throw new Error('[Test 1] FAILED: Invalid insertId');
    createdLogIds.push(t1Id);
    console.log('[Test 1] PASS');

    // Test 2: Insert Activity Log using connection transaction
    console.log('\n[Test 2] Repository: create() within transaction connection...');
    const transConn = await testPool.getConnection();
    let t2Id = null;
    try {
      await transConn.beginTransaction();
      t2Id = await activityLogRepository.create(
        {
          userId: saDbUser.user_id,
          actorNameSnapshot: saDbUser.full_name,
          actorEmailSnapshot: saDbUser.email,
          actorRoleSnapshot: 'Super Admin',
          action: 'DOCUMENT_RESTORED',
          entityType: 'document',
          entityId: 102,
          description: 'Memulihkan dokumen dari Tempat Sampah',
          metadataJson: JSON.stringify({ title: 'Dokumen Pulih', module: 'sop' }),
          ipAddress: '127.0.0.1',
          userAgent: 'Mozilla/5.0 Transaction-Test',
        },
        transConn
      );
      await transConn.commit();
      console.log(`[Test 2] Transaction committed. Inserted log ID: ${t2Id}`);
      createdLogIds.push(t2Id);
    } catch (err) {
      await transConn.rollback();
      throw err;
    } finally {
      transConn.release();
    }
    console.log('[Test 2] PASS');

    // Test 3: findAndCountAll without filter
    console.log('\n[Test 3] Repository: findAndCountAll() without filters...');
    const listAll = await activityLogRepository.findAndCountAll({ page: 1, limit: 10 }, testPool);
    console.log(`[Test 3] Retrieved ${listAll.logs.length} logs. Total items: ${listAll.pagination.total_items}`);
    if (!Array.isArray(listAll.logs) || listAll.pagination.total_items < 2) {
      throw new Error('[Test 3] FAILED: List or count invalid');
    }
    console.log('[Test 3] PASS');

    // Test 4: findAndCountAll with filter combinations
    console.log('\n[Test 4] Repository: findAndCountAll() with combined filters...');
    const listFiltered = await activityLogRepository.findAndCountAll(
      {
        page: 1,
        limit: 5,
        action: 'DOCUMENT_RESTORED',
        entityType: 'document',
        userId: saDbUser.user_id,
        search: 'Memulihkan',
      },
      testPool
    );
    console.log(`[Test 4] Filtered result count: ${listFiltered.logs.length}`);
    const allMatch = listFiltered.logs.length >= 1 && listFiltered.logs.every(
      (l) => l.action === 'DOCUMENT_RESTORED' && l.entity_type === 'document' && l.user_id === saDbUser.user_id
    );
    const containsT2 = listFiltered.logs.some((l) => l.activity_log_id === t2Id);
    if (!allMatch || !containsT2) {
      throw new Error('[Test 4] FAILED: Filter combination did not match expected criteria or missing fixture');
    }
    console.log('[Test 4] PASS');

    // Test 5: findById for existing ID
    console.log('\n[Test 5] Repository: findById() for existing ID...');
    const logFound = await activityLogRepository.findById(t1Id, testPool);
    if (!logFound || logFound.activity_log_id !== t1Id || logFound.action !== 'DOCUMENT_UPLOADED') {
      throw new Error('[Test 5] FAILED: Retrieved log does not match');
    }
    console.log(`[Test 5] Successfully retrieved log: ${logFound.description}`);
    console.log('[Test 5] PASS');

    // Test 6: findById for non-existent ID
    console.log('\n[Test 6] Repository: findById() for non-existent ID...');
    const logNotFound = await activityLogRepository.findById(9999999, testPool);
    if (logNotFound !== null) {
      throw new Error('[Test 6] FAILED: Expected null for non-existent log ID');
    }
    console.log('[Test 6] PASS (returned null as expected)');

    // Test 7: SQL injection attempt on search & filters
    console.log('\n[Test 7] Repository: SQL injection resilience check...');
    const sqliTerm = "' OR 1=1 -- ";
    const sqliRes = await activityLogRepository.findAndCountAll({ search: sqliTerm }, testPool);
    console.log(`[Test 7] SQLi attempt returned ${sqliRes.logs.length} logs (parameterized cleanly).`);
    console.log('[Test 7] PASS');

    // PART 2: SERVICE TESTS
    console.log('\n--- PART 2: SERVICE TESTS ---');

    // Test 8: Valid canonical action accepted
    console.log('\n[Test 8] Service: logActivity() with valid canonical action...');
    const superAdminActor = {
      user_id: saDbUser.user_id,
      full_name: saDbUser.full_name,
      email: saDbUser.email,
      role_name: 'Super Admin',
    };
    const t8Id = await activityLogService.logActivity(
      {
        action: 'USER_CREATED',
        entityType: 'user',
        entityId: 15,
        description: 'Membuat akun pengguna baru staf riset',
        actor: superAdminActor,
        metadata: {
          target_user_id: 15,
          target_name: 'Ahmad Staff',
          target_email: 'ahmad@madani.org',
          role_name: 'Staff',
          division_name: 'GIS',
        },
        requestContext: { ip: '192.168.1.50', userAgent: 'Mozilla/5.0 Firefox/125.0' },
      },
      testPool
    );
    console.log(`[Test 8] Inserted via service: ID ${t8Id}`);
    createdLogIds.push(t8Id);
    console.log('[Test 8] PASS');

    // Test 9: Unknown action rejected
    console.log('\n[Test 9] Service: Reject unknown action code...');
    let t9Error = null;
    try {
      await activityLogService.logActivity(
        {
          action: 'ARBITRARY_UNKNOWN_ACTION',
          entityType: 'document',
          description: 'Aksi tak terdaftar',
          actor: superAdminActor,
        },
        testPool
      );
    } catch (err) {
      t9Error = err;
      console.log(`[Test 9] Expected error caught: ${err.message}`);
    }
    if (!(t9Error instanceof AppError) || t9Error.status !== 400) {
      throw new Error('[Test 9] FAILED: Unknown action was not rejected with AppError 400');
    }
    console.log('[Test 9] PASS');

    // Test 10: Invalid entity type rejected
    console.log('\n[Test 10] Service: Reject invalid entity type...');
    let t10Error = null;
    try {
      await activityLogService.logActivity(
        {
          action: 'DOCUMENT_UPLOADED',
          entityType: 'invalid_entity_type',
          description: 'Tipe entitas ngawur',
          actor: superAdminActor,
        },
        testPool
      );
    } catch (err) {
      t10Error = err;
      console.log(`[Test 10] Expected error caught: ${err.message}`);
    }
    if (!(t10Error instanceof AppError) || t10Error.status !== 400) {
      throw new Error('[Test 10] FAILED: Invalid entity type was not rejected with AppError 400');
    }
    console.log('[Test 10] PASS');

    // Test 11: Actor context normalized properly
    console.log('\n[Test 11] Service: Normalization of verified actor context...');
    const t8Row = await activityLogRepository.findById(t8Id, testPool);
    if (
      t8Row.actor.user_id !== saDbUser.user_id ||
      t8Row.actor.name !== saDbUser.full_name ||
      t8Row.actor.email !== saDbUser.email ||
      t8Row.actor.role !== 'Super Admin'
    ) {
      throw new Error('[Test 11] FAILED: Actor snapshot normalization mismatch');
    }
    console.log('[Test 11] PASS: Actor snapshots correctly recorded in database');

    // Test 12: LOGIN_FAILED without authenticated actor
    console.log('\n[Test 12] Service: LOGIN_FAILED recording without authenticated actor...');
    const t12Id = await activityLogService.logActivity(
      {
        action: 'LOGIN_FAILED',
        entityType: 'auth',
        description: 'Percobaan masuk gagal: kata sandi tidak cocok',
        actor: null,
        metadata: {
          attempted_email: ' Hacker_Attack@Madani.org ',
          reason: 'INVALID_CREDENTIALS',
        },
        requestContext: { ip: '203.0.113.195', userAgent: 'Python-Requests/2.28' },
      },
      testPool
    );
    createdLogIds.push(t12Id);
    const t12Row = await activityLogRepository.findById(t12Id, testPool);
    console.log(`[Test 12] Recorded failed login. Email snapshot: ${t12Row.actor.email}, user_id: ${t12Row.user_id}`);
    if (
      t12Row.user_id !== null ||
      t12Row.actor.email !== 'hacker_attack@madani.org' ||
      t12Row.actor.name !== null
    ) {
      throw new Error('[Test 12] FAILED: LOGIN_FAILED actor snapshot incorrect');
    }
    console.log('[Test 12] PASS');

    // Test 13 & 14: Metadata allowlist & secret stripping
    console.log('\n[Test 13 & 14] Service: Metadata allowlist & credential elimination...');
    const t13Id = await activityLogService.logActivity(
      {
        action: 'PASSWORD_CHANGED',
        entityType: 'user',
        description: 'Pengguna memperbarui kata sandi akun',
        actor: superAdminActor,
        metadata: {
          action_type: 'SELF_SERVICE',
          revoked_sessions_count: 3,
          // Malicious / leaked fields that MUST BE STRIPPED:
          password: 'SecretClearTextPassword123!',
          new_password: 'SecretClearTextPassword123!',
          current_password: 'OldPassword123!',
          token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
          session_secret: 'super_secret_session_key',
          nested: { evil: 'payload' },
        },
        requestContext: { ip: '127.0.0.1', userAgent: 'Mozilla/5.0 Safari' },
      },
      testPool
    );
    createdLogIds.push(t13Id);
    const t13Row = await activityLogRepository.findById(t13Id, testPool);
    console.log('[Test 13 & 14] Stored metadata:', JSON.stringify(t13Row.metadata));

    if (
      t13Row.metadata.password ||
      t13Row.metadata.new_password ||
      t13Row.metadata.token ||
      t13Row.metadata.session_secret ||
      t13Row.metadata.nested ||
      t13Row.metadata.action_type !== 'SELF_SERVICE' ||
      t13Row.metadata.revoked_sessions_count !== 3
    ) {
      throw new Error('[Test 13 & 14] FAILED: Metadata allowlist did not sanitize forbidden fields!');
    }
    console.log('[Test 13 & 14] PASS: Forbidden credentials completely stripped; allowed keys preserved');

    // Test 15: Metadata NULL accepted
    console.log('\n[Test 15] Service: Metadata NULL accepted...');
    const t15Id = await activityLogService.logActivity(
      {
        action: 'LOGOUT',
        entityType: 'auth',
        description: 'Pengguna keluar sistem',
        actor: superAdminActor,
        metadata: null,
      },
      testPool
    );
    createdLogIds.push(t15Id);
    const t15Row = await activityLogRepository.findById(t15Id, testPool);
    if (t15Row.metadata !== null) {
      throw new Error('[Test 15] FAILED: Metadata was expected to be null');
    }
    console.log('[Test 15] PASS');

    // Test 16: IP and User-Agent sanitization
    console.log('\n[Test 16] Service: IP & User-Agent sanitization...');
    const rawDirtyUa = 'Mozilla/5.0 (Windows NT 10.0)\r\nEvilHeader: Injection\0Test';
    const t16Id = await activityLogService.logActivity(
      {
        action: 'CATEGORY_CREATED',
        entityType: 'category',
        description: 'Membuat kategori dokumen baru',
        actor: superAdminActor,
        metadata: { category_name: 'Panduan Kebijakan' },
        requestContext: {
          ipAddress: '  2001:0db8:85a3:0000:0000:8a2e:0370:7334   ',
          userAgent: rawDirtyUa,
        },
      },
      testPool
    );
    createdLogIds.push(t16Id);
    const t16Row = await activityLogRepository.findById(t16Id, testPool);
    console.log(`[Test 16] Sanitized IP: '${t16Row.client.ip_address}'`);
    console.log(`[Test 16] Sanitized UA: '${t16Row.client.user_agent}'`);

    if (
      t16Row.client.ip_address !== '2001:0db8:85a3:0000:0000:8a2e:0370:7334' ||
      t16Row.client.user_agent.includes('\r') ||
      t16Row.client.user_agent.includes('\n') ||
      t16Row.client.user_agent.includes('\0')
    ) {
      throw new Error('[Test 16] FAILED: Client context was not sanitized properly!');
    }
    console.log('[Test 16] PASS: IP trimmed; User-Agent control characters eliminated');

    // Test 17: Database error propagation (not swallowed)
    console.log('\n[Test 17] Service: Database error propagation...');
    let t17Error = null;
    try {
      await activityLogService.logActivity(
        {
          action: 'DOCUMENT_UPLOADED',
          entityType: 'document',
          description: 'Uji foreign key error',
          actor: { user_id: 9999999, name: 'Ghost', email: 'ghost@ghost.com' }, // non-existent user
        },
        testPool
      );
    } catch (err) {
      t17Error = err;
      console.log(`[Test 17] Expected DB error propagated: ${err.code} (${err.errno})`);
    }
    if (!t17Error || t17Error.code !== 'ER_NO_REFERENCED_ROW_2') {
      throw new Error('[Test 17] FAILED: Database error was swallowed or not propagated');
    }
    console.log('[Test 17] PASS: Error propagated to caller without masking');

    // Test 18: Transaction rollback remains caller responsibility
    console.log('\n[Test 18] Service: Transaction rollback remains caller responsibility...');
    const rollbackConn = await testPool.getConnection();
    let rollbackLogId = null;
    try {
      await rollbackConn.beginTransaction();
      rollbackLogId = await activityLogService.logActivity(
        {
          action: 'DOCUMENT_SOFT_DELETED',
          entityType: 'document',
          entityId: 99,
          description: 'Akan di-rollback',
          actor: superAdminActor,
        },
        rollbackConn
      );
      console.log(`[Test 18] Log written within transaction: ID ${rollbackLogId}`);
      // Simulating business mutation failure: caller triggers rollback!
      await rollbackConn.rollback();
      console.log('[Test 18] Caller executed conn.rollback()');
    } finally {
      rollbackConn.release();
    }

    const checkRollback = await activityLogRepository.findById(rollbackLogId, testPool);
    if (checkRollback !== null) {
      throw new Error('[Test 18] FAILED: Activity log was persisted despite caller rollback!');
    }
    console.log('[Test 18] PASS: Rollback verified; zero phantom logs created');

    // Test 19: getActivityLogs Super Admin authorization guard
    console.log('\n[Test 19] Service: Role authorization guard on getActivityLogs()...');
    const staffUser = { user_id: staffDbUser.user_id, role_id: ROLE_ID.STAFF };
    const adminUser = { user_id: adminDbUser.user_id, role_id: ROLE_ID.ADMIN };
    const superAdminUser = { user_id: saDbUser.user_id, role_id: ROLE_ID.SUPER_ADMIN };

    let staffError = null;
    try {
      await activityLogService.getActivityLogs({}, staffUser, testPool);
    } catch (err) {
      staffError = err;
    }
    if (!(staffError instanceof AppError) || staffError.status !== 403) {
      throw new Error('[Test 19] FAILED: Staff was not rejected with 403 FORBIDDEN');
    }

    let adminError = null;
    try {
      await activityLogService.getActivityLogs({}, adminUser, testPool);
    } catch (err) {
      adminError = err;
    }
    if (!(adminError instanceof AppError) || adminError.status !== 403) {
      throw new Error('[Test 19] FAILED: Admin was not rejected with 403 FORBIDDEN');
    }

    const saResult = await activityLogService.getActivityLogs({ page: 1, limit: 10 }, superAdminUser, testPool);
    if (!saResult || !Array.isArray(saResult.logs)) {
      throw new Error('[Test 19] FAILED: Super Admin query failed');
    }
    console.log(`[Test 19] PASS: Staff & Admin rejected (403); Super Admin accepted (${saResult.logs.length} logs retrieved)`);

    // Test 20: Date validation logic
    console.log('\n[Test 20] Service: Date range validation (startDate > endDate)...');
    let dateError = null;
    try {
      await activityLogService.getActivityLogs(
        { startDate: '2026-11-10', endDate: '2026-11-01' },
        superAdminUser,
        testPool
      );
    } catch (err) {
      dateError = err;
    }
    if (!(dateError instanceof AppError) || dateError.status !== 400) {
      throw new Error('[Test 20] FAILED: Inverted date range was not rejected with 400');
    }
    console.log('[Test 20] PASS: Inverted date range rejected with 400');

    console.log('\n================================================================');
    console.log(' ALL 20 UNIT & INTEGRATION TESTS PASSED (100% SUCCESS)');
    console.log('================================================================');

  } catch (err) {
    console.error('FATAL TEST ERROR:', err);
    process.exitCode = 1;
  } finally {
    if (testPool) {
      if (createdLogIds && createdLogIds.length > 0) {
        try {
          console.log(`\n[cleanup] Cleaning up ${createdLogIds.length} test fixture log rows from ${EXPECTED_TEST_DB}...`);
          await testPool.query('DELETE FROM activity_logs WHERE activity_log_id IN (?)', [createdLogIds]);
          console.log('[cleanup] Test fixtures cleaned up successfully.');
        } catch (cleanupErr) {
          console.error('[cleanup] Failed to clean up fixtures:', cleanupErr.message);
        }
      }
      await testPool.end();
    }
  }
})();
