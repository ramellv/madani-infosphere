'use strict';

/**
 * tests/unit/test-safety-guard-unit.js
 * Pure in-memory unit tests for Test Safety Guard, RBAC Constants,
 * Division-Section Permissions, and Activity Log Sanitization.
 *
 * Characteristics:
 * - ZERO database connections (no SQL queries, no socket opens).
 * - Fast, deterministic execution via standard Node.js `assert`.
 * - Validates fail-closed safety invariant: development DB is strictly prohibited.
 */

// Force test environment mode before any module loading
process.env.NODE_ENV = 'test';
process.env.APP_ENV = 'test';
process.env.DB_NAME = 'madani_infosphere_revision2_test';

const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');

const {
  assertTestConfigIsolated,
  REQUIRED_TEST_DB,
  PROHIBITED_DBS,
  PROHIBITED_DEV_DB,
  REQUIRED_TEST_UPLOAD_DIR,
  PROHIBITED_DEV_UPLOAD_DIR,
} = require('../../src/utils/testGuard');

const {
  ROLE_ID,
  ROLE_NAME,
  VALID_ROLE_IDS,
  ADMIN_EQUIVALENT_ROLE_IDS,
  SYSTEM_MANAGEMENT_ROLE_IDS,
  isKnownRoleId,
  isAdminEquivalentRole,
  isSystemManagementRole,
} = require('../../src/constants/roles');

const {
  ALLOWED_MODULES,
  DIVISION_SECTION_PERMISSIONS,
  getAllowedSectionsForStaff,
  hasAnyUploadSectionForStaff,
} = require('../../src/constants/permissions');

const {
  CANONICAL_ACTIONS,
  CANONICAL_ENTITY_TYPES,
  METADATA_ALLOWLIST_BY_ACTION,
  sanitizeMetadata,
  sanitizeClientContext,
  normalizeActor,
} = require('../../src/services/activity-log.service');

let passedTests = 0;
let totalTests = 0;

function runTest(testName, fn) {
  totalTests++;
  const originalError = console.error;
  try {
    fn();
    passedTests++;
    console.log(`  [PASS] Test ${totalTests}: ${testName}`);
  } catch (err) {
    console.error = originalError;
    console.error(`  [FAIL] Test ${totalTests}: ${testName}`);
    console.error(`         ${err.message}`);
    throw err;
  }
}

function expectThrow(fn, expectedRegex) {
  const originalError = console.error;
  console.error = () => {};
  try {
    assert.throws(fn, expectedRegex);
  } finally {
    console.error = originalError;
  }
}

console.log('================================================================');
console.log(' RUNNING BACKEND PURE UNIT TESTS (ZERO DATABASE DEPENDENCY)');
console.log('================================================================\n');

// -----------------------------------------------------------------------------
// Group 1: Safety Guard Configuration Validation (assertTestConfigIsolated)
// -----------------------------------------------------------------------------
console.log('--- Group 1: Safety Guard Configuration Isolation ---');

runTest('assertTestConfigIsolated accepts strictly valid test configuration overrides', () => {
  const result = assertTestConfigIsolated({
    nodeEnv: 'test',
    appEnv: 'test',
    dbName: REQUIRED_TEST_DB,
    uploadDir: REQUIRED_TEST_UPLOAD_DIR,
  });
  assert.strictEqual(result.dbName, REQUIRED_TEST_DB);
  assert.strictEqual(result.uploadDir, REQUIRED_TEST_UPLOAD_DIR);
});

runTest('assertTestConfigIsolated rejects NODE_ENV !== "test" (fail-closed)', () => {
  const invalidEnvs = ['development', 'production', 'staging', '', null, undefined];
  for (const envVal of invalidEnvs) {
    expectThrow(
      () =>
        assertTestConfigIsolated({
          nodeEnv: envVal,
          dbName: REQUIRED_TEST_DB,
          uploadDir: REQUIRED_TEST_UPLOAD_DIR,
        }),
      /SAFETY_GUARD_ABORT/
    );
  }
});

runTest('assertTestConfigIsolated rejects APP_ENV when set to non-test value', () => {
  const invalidAppEnvs = ['production', 'development', 'staging'];
  for (const appEnv of invalidAppEnvs) {
    expectThrow(
      () =>
        assertTestConfigIsolated({
          nodeEnv: 'test',
          appEnv,
          dbName: REQUIRED_TEST_DB,
          uploadDir: REQUIRED_TEST_UPLOAD_DIR,
        }),
      /SAFETY_GUARD_ABORT/
    );
  }
});

runTest('assertTestConfigIsolated rejects empty or blank database names', () => {
  const blankNames = ['', '   ', null, undefined];
  for (const dbName of blankNames) {
    expectThrow(
      () =>
        assertTestConfigIsolated({
          nodeEnv: 'test',
          dbName,
          uploadDir: REQUIRED_TEST_UPLOAD_DIR,
        }),
      /SAFETY_GUARD_ABORT/
    );
  }
});

runTest('assertTestConfigIsolated rejects ALL prohibited databases in PROHIBITED_DBS', () => {
  assert.ok(PROHIBITED_DBS.includes('madani_infosphere'));
  for (const prohibitedDb of PROHIBITED_DBS) {
    expectThrow(
      () =>
        assertTestConfigIsolated({
          nodeEnv: 'test',
          dbName: prohibitedDb,
          uploadDir: REQUIRED_TEST_UPLOAD_DIR,
        }),
      /DILARANG MUTLAK mengonfigurasi database terlarang/
    );
  }
});

runTest('assertTestConfigIsolated rejects unlisted database names not matching REQUIRED_TEST_DB', () => {
  const unlistedDbs = ['madani_infosphere_unknown', 'production_db', 'test_db_custom'];
  for (const dbName of unlistedDbs) {
    expectThrow(
      () =>
        assertTestConfigIsolated({
          nodeEnv: 'test',
          dbName,
          uploadDir: REQUIRED_TEST_UPLOAD_DIR,
        }),
      /BUKAN "madani_infosphere_revision2_test"/
    );
  }
});

runTest('assertTestConfigIsolated rejects operational development upload directory', () => {
  expectThrow(
    () =>
      assertTestConfigIsolated({
        nodeEnv: 'test',
        dbName: REQUIRED_TEST_DB,
        uploadDir: PROHIBITED_DEV_UPLOAD_DIR,
      }),
    /DILARANG MUTLAK menggunakan direktori operasional saat pengujian/
  );
});

runTest('assertTestConfigIsolated rejects unapproved upload directories', () => {
  expectThrow(
    () =>
      assertTestConfigIsolated({
        nodeEnv: 'test',
        dbName: REQUIRED_TEST_DB,
        uploadDir: path.resolve(__dirname, '../../uploads_unapproved'),
      }),
    /BUKAN/
  );
});

// -----------------------------------------------------------------------------
// Group 2: Role Constants & Authorization Helpers
// -----------------------------------------------------------------------------
console.log('\n--- Group 2: Role Constants & RBAC Helpers ---');

runTest('ROLE_ID defines exact canonical roles: ADMIN(1), STAFF(2), SUPER_ADMIN(3)', () => {
  assert.strictEqual(ROLE_ID.ADMIN, 1);
  assert.strictEqual(ROLE_ID.STAFF, 2);
  assert.strictEqual(ROLE_ID.SUPER_ADMIN, 3);
  assert.deepStrictEqual(VALID_ROLE_IDS, [1, 2, 3]);
});

runTest('ROLE_NAME accurately labels system roles', () => {
  assert.strictEqual(ROLE_NAME[ROLE_ID.ADMIN], 'Admin');
  assert.strictEqual(ROLE_NAME[ROLE_ID.STAFF], 'Staff');
  assert.strictEqual(ROLE_NAME[ROLE_ID.SUPER_ADMIN], 'Super Admin');
});

runTest('isKnownRoleId validates integer system role IDs', () => {
  assert.strictEqual(isKnownRoleId(1), true);
  assert.strictEqual(isKnownRoleId(2), true);
  assert.strictEqual(isKnownRoleId(3), true);
  assert.strictEqual(isKnownRoleId(0), false);
  assert.strictEqual(isKnownRoleId(4), false);
  assert.strictEqual(isKnownRoleId('1'), false);
  assert.strictEqual(isKnownRoleId(null), false);
  assert.strictEqual(isKnownRoleId(undefined), false);
});

runTest('isAdminEquivalentRole authorizes Admin and Super Admin, rejects Staff', () => {
  assert.strictEqual(isAdminEquivalentRole(ROLE_ID.ADMIN), true);
  assert.strictEqual(isAdminEquivalentRole(ROLE_ID.SUPER_ADMIN), true);
  assert.strictEqual(isAdminEquivalentRole(ROLE_ID.STAFF), false);
  assert.strictEqual(isAdminEquivalentRole(99), false);
});

runTest('isSystemManagementRole authorizes strictly Super Admin only', () => {
  assert.strictEqual(isSystemManagementRole(ROLE_ID.SUPER_ADMIN), true);
  assert.strictEqual(isSystemManagementRole(ROLE_ID.ADMIN), false);
  assert.strictEqual(isSystemManagementRole(ROLE_ID.STAFF), false);
  assert.deepStrictEqual(SYSTEM_MANAGEMENT_ROLE_IDS, [ROLE_ID.SUPER_ADMIN]);
});

// -----------------------------------------------------------------------------
// Group 3: Document Permissions & Division Capabilities
// -----------------------------------------------------------------------------
console.log('\n--- Group 3: Document Permissions & Division Matrix ---');

runTest('ALLOWED_MODULES contains exact canonical modules', () => {
  assert.deepStrictEqual(ALLOWED_MODULES, ['program', 'knowledge_center', 'sop']);
});

runTest('DIVISION_SECTION_PERMISSIONS defines mappings for all 10 divisions', () => {
  const divisions = Object.keys(DIVISION_SECTION_PERMISSIONS).map(Number);
  assert.strictEqual(divisions.length, 10);
  for (let d = 1; d <= 10; d++) {
    assert.ok(divisions.includes(d), `Division ${d} must be mapped`);
  }
});

runTest('getAllowedSectionsForStaff resolves program division sections', () => {
  assert.deepStrictEqual(getAllowedSectionsForStaff({ divisionId: 1 }), [1]);
  assert.deepStrictEqual(getAllowedSectionsForStaff({ divisionId: 2 }), [2]);
  assert.deepStrictEqual(getAllowedSectionsForStaff({ divisionId: 3 }), [3]);
  assert.deepStrictEqual(getAllowedSectionsForStaff({ divisionId: 4 }), [4]);
});

runTest('getAllowedSectionsForStaff resolves multi-section divisions', () => {
  assert.deepStrictEqual(getAllowedSectionsForStaff({ divisionId: 7 }), [6, 10]);
  assert.deepStrictEqual(getAllowedSectionsForStaff({ divisionId: 9 }), [5, 7, 11]);
});

runTest('getAllowedSectionsForStaff preserves read-only for Division 10 (Direksi)', () => {
  assert.deepStrictEqual(getAllowedSectionsForStaff({ divisionId: 10 }), []);
  assert.strictEqual(hasAnyUploadSectionForStaff({ divisionId: 10 }), false);
});

runTest('hasAnyUploadSectionForStaff returns true for upload-capable divisions', () => {
  assert.strictEqual(hasAnyUploadSectionForStaff({ divisionId: 1 }), true);
  assert.strictEqual(hasAnyUploadSectionForStaff({ divisionId: 5 }), true);
  assert.strictEqual(hasAnyUploadSectionForStaff({ divisionId: 7 }), true);
});

// -----------------------------------------------------------------------------
// Group 4: Activity Log Sanitization & Normalization Pure Functions
// -----------------------------------------------------------------------------
console.log('\n--- Group 4: Activity Log Pure Helpers ---');

runTest('CANONICAL_ACTIONS catalog contains exact 5 document lifecycle events', () => {
  const expectedActions = [
    'DOCUMENT_UPLOADED',
    'DOCUMENT_DELETED',
    'DOCUMENT_RESTORED',
    'DOCUMENT_PHOTOS_ADDED',
    'DOCUMENT_PHOTO_DELETED',
    'DOCUMENT_FILE_REPLACED',
  ];
  assert.deepStrictEqual([...CANONICAL_ACTIONS], expectedActions);
});

runTest('CANONICAL_ENTITY_TYPES catalog contains strictly "document"', () => {
  assert.deepStrictEqual([...CANONICAL_ENTITY_TYPES], ['document']);
});

runTest('sanitizeMetadata eliminates unapproved keys, passwords, and tokens', () => {
  const dirtyMetadata = {
    title: 'Laporan Tahunan 2026',
    module: 'program',
    password: 'SuperSecretPassword123!',
    token: 'jwt.token.here',
    hashed_password: '$2a$10$xyz',
    secret_key: 'confidential',
  };

  const sanitized = sanitizeMetadata('DOCUMENT_UPLOADED', dirtyMetadata);
  assert.ok(sanitized !== null);
  assert.strictEqual(sanitized.title, 'Laporan Tahunan 2026');
  assert.strictEqual(sanitized.module, 'program');
  assert.strictEqual(sanitized.password, undefined);
  assert.strictEqual(sanitized.token, undefined);
  assert.strictEqual(sanitized.hashed_password, undefined);
  assert.strictEqual(sanitized.secret_key, undefined);
});

runTest('sanitizeMetadata returns null for invalid or empty inputs', () => {
  assert.strictEqual(sanitizeMetadata('DOCUMENT_UPLOADED', null), null);
  assert.strictEqual(sanitizeMetadata('DOCUMENT_UPLOADED', undefined), null);
  assert.strictEqual(sanitizeMetadata('DOCUMENT_UPLOADED', 'string'), null);
  assert.strictEqual(sanitizeMetadata('DOCUMENT_UPLOADED', []), null);
  assert.strictEqual(sanitizeMetadata('DOCUMENT_UPLOADED', {}), null);
  assert.strictEqual(sanitizeMetadata('UNKNOWN_ACTION', { title: 'Test' }), null);
});

runTest('sanitizeMetadata clamps long string values to 500 characters', () => {
  const longTitle = 'X'.repeat(600);
  const sanitized = sanitizeMetadata('DOCUMENT_UPLOADED', { title: longTitle });
  assert.strictEqual(sanitized.title.length, 500);
});

runTest('sanitizeClientContext extracts and clamps IPv4 and IPv6 addresses', () => {
  const ipv4 = sanitizeClientContext({ ip: ' 192.168.1.100 ' });
  assert.strictEqual(ipv4.ipAddress, '192.168.1.100');

  const longIp = '2001:0db8:85a3:0000:0000:8a2e:0370:7334:extra:padding:bytes:too:long';
  const clampedIp = sanitizeClientContext({ ip: longIp });
  assert.strictEqual(clampedIp.ipAddress.length, 45);
});

runTest('sanitizeClientContext strips ASCII control characters from User-Agent', () => {
  const dirtyUa = 'Mozilla/5.0 \x00\x08Malicious\x1F\x7F Browser/1.0';
  const result = sanitizeClientContext({ headers: { 'user-agent': dirtyUa } });
  assert.strictEqual(result.userAgent, 'Mozilla/5.0 Malicious Browser/1.0');
});

runTest('sanitizeClientContext handles missing or empty context safely', () => {
  assert.deepStrictEqual(sanitizeClientContext(null), { ipAddress: null, userAgent: null });
  assert.deepStrictEqual(sanitizeClientContext({}), { ipAddress: null, userAgent: null });
  assert.deepStrictEqual(sanitizeClientContext({ ip: '   ', userAgent: '' }), {
    ipAddress: null,
    userAgent: null,
  });
});

runTest('normalizeActor formats authenticated user snapshots accurately', () => {
  const user = {
    user_id: 1,
    full_name: 'Super Administrator',
    email: 'admin@madani.org',
    role_name: 'Super Admin',
  };
  const snapshot = normalizeActor('DOCUMENT_UPLOADED', user);
  assert.strictEqual(snapshot.userId, 1);
  assert.strictEqual(snapshot.actorNameSnapshot, 'Super Administrator');
  assert.strictEqual(snapshot.actorEmailSnapshot, 'admin@madani.org');
  assert.strictEqual(snapshot.actorRoleSnapshot, 'Super Admin');
});

runTest('normalizeActor normalizes LOGIN_FAILED events without actor user', () => {
  const snapshot = normalizeActor('LOGIN_FAILED', null, { attempted_email: ' HACKER@test.com ' });
  assert.strictEqual(snapshot.userId, null);
  assert.strictEqual(snapshot.actorNameSnapshot, null);
  assert.strictEqual(snapshot.actorEmailSnapshot, 'hacker@test.com');
  assert.strictEqual(snapshot.actorRoleSnapshot, null);
});

console.log('\n================================================================');
console.log(` UNIT TEST SUMMARY: ${passedTests}/${totalTests} PASSED (100%)`);
console.log('================================================================\n');

process.exit(0);
