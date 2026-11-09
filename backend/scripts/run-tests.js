'use strict';

/**
 * scripts/run-tests.js
 * Centralized Test Runner for Madani Infosphere Backend.
 *
 * Usage:
 *   node scripts/run-tests.js [unit|db|all]
 *
 * Modes:
 *   unit (default) : Runs pure in-memory unit tests with ZERO database dependencies.
 *   db             : Runs isolated integration suites against REQUIRED_TEST_DB.
 *                    Mandatory fail-closed preflight safety check runs before any suite.
 *   all            : Executes unit suite, then db suite sequentially.
 */

// Force test environment mode before any module loading
process.env.NODE_ENV = 'test';
process.env.APP_ENV = 'test';

const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { assertTestConfigIsolated, REQUIRED_TEST_DB } = require('../src/utils/testGuard');

const BACKEND_ROOT = path.resolve(__dirname, '..');

// 1. Pure Unit Test Suites (0 database queries, pure logic & safety guards)
const UNIT_TEST_SUITES = [
  {
    name: 'Unit: Safety Guard, Roles, Permissions & Sanitization',
    file: 'tests/unit/test-safety-guard-unit.js',
  },
];

// 2. Database Integration Test Suites (Target: REQUIRED_TEST_DB)
const DB_TEST_SUITES = [
  { name: 'Authentication & Session Management', file: 'scripts/test-auth-session.js' },
  { name: 'Last Active Super Admin Protection', file: 'scripts/test-last-super-admin.js' },
  { name: 'RBAC Modern Document & Division Permissions', file: 'scripts/test-rbac-document-division.js' },
  { name: 'Soft Delete, Restore & Activity Log Lifecycle', file: 'scripts/test-soft-delete-activity-log.js' },
  { name: 'Google Drive Integration', file: 'scripts/test-google-drive-integration.js' },
  { name: 'Dashboard Endpoints', file: 'scripts/test-dashboard-endpoints.js' },
  { name: 'Modul 4A: Document Management Core', file: 'scripts/test-modul-4a.js' },
  { name: 'Modul 5A: Categories & Tags Master Data', file: 'scripts/test-modul-5a.js' },
  { name: 'Modul 5B Step 1: Divisions & Roles Reference', file: 'scripts/test-modul-5b-step1.js' },
  { name: 'Modul 5B Step 2: User Management & Self-Protection', file: 'scripts/test-modul-5b-step2.js' },
  { name: 'Modul 6: Whats Up Madani Backend Slice 1', file: 'scripts/test-modul-6.js' },
  { name: 'Modul 7: Weekly Meetings Slice 1 & RBAC', file: 'scripts/test-modul-7.js' },
  { name: 'Modul 7: Weekly Meeting Documents & Replacements', file: 'scripts/test-modul-7-document.js' },
  { name: 'Modul 8: Contact Persons Directory', file: 'scripts/test-modul-8.js' },
  { name: 'Modul 9: Global Search Service Integration', file: 'scripts/test-modul-9.js' },
  { name: 'Modul 10: Auto-Description Service Integration', file: 'scripts/test-modul-10.js' },
  { name: 'Revisi Validasi: Meetings & Contacts Constraints', file: 'scripts/test-revisi-validasi.js' },
  { name: 'Batch 1 RBAC Verification: Meetings & Contacts', file: 'scripts/test-batch-1-verification.js' },
  { name: 'RBAC Matrix: Weekly Meetings & Contact Persons', file: 'scripts/test-rbac-meetings-contacts.js' },
  { name: 'Phase 2.4B: Activity Log Query API', file: 'test_phase_2_4b.js' },
  { name: 'Phase 3B: Document Photos Core Service', file: 'test_phase_3b_photo_core.js' },
  { name: 'Phase 3B: Document Photos Express Routes', file: 'test_phase_3b_photo_routes.js' },
  { name: 'Phase 3B: Document Photos Audit & Activity Trail', file: 'test_phase_3b_photo_audit.js' },
];

function printHeader(mode) {
  console.log('================================================================');
  console.log(` MADANI INFOSPHERE — BACKEND TEST RUNNER`);
  console.log(` Mode: ${mode.toUpperCase()}`);
  console.log(` Timestamp: ${new Date().toISOString()}`);
  console.log('================================================================\n');
}

function runSuite(suite, index, total) {
  const filePath = path.resolve(BACKEND_ROOT, suite.file);
  console.log(`[${index}/${total}] RUNNING: ${suite.name}`);
  console.log(`      Path: ${suite.file}`);

  const startTime = Date.now();
  const result = spawnSync(process.execPath, [filePath], {
    cwd: BACKEND_ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      APP_ENV: 'test',
      DB_NAME: REQUIRED_TEST_DB,
    },
    stdio: 'inherit',
  });

  const durationMs = Date.now() - startTime;
  const passed = result.status === 0;

  if (passed) {
    console.log(`[OK] COMPLETED: ${suite.name} (${durationMs}ms)\n`);
  } else {
    console.error(`[FAIL] FAILED: ${suite.name} (exit code ${result.status}, ${durationMs}ms)\n`);
  }

  return {
    name: suite.name,
    file: suite.file,
    passed,
    exitCode: result.status,
    durationMs,
  };
}

function printSummary(results, totalDurationMs) {
  console.log('================================================================');
  console.log(' TEST EXECUTION SUMMARY');
  console.log('================================================================');

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.filter((r) => !r.passed).length;

  for (const r of results) {
    const statusTag = r.passed ? '[PASS]' : '[FAIL]';
    const durationSec = (r.durationMs / 1000).toFixed(2);
    console.log(`  ${statusTag} ${r.name.padEnd(55)} (${durationSec}s)`);
  }

  console.log('----------------------------------------------------------------');
  console.log(` Total Suites : ${results.length}`);
  console.log(` Passed       : ${passedCount}`);
  console.log(` Failed       : ${failedCount}`);
  console.log(` Elapsed Time : ${(totalDurationMs / 1000).toFixed(2)}s`);
  console.log('================================================================\n');

  return failedCount === 0;
}

function main() {
  const rawArg = (process.argv[2] || 'unit').toLowerCase().trim();
  const validModes = ['unit', 'db', 'all'];

  if (!validModes.includes(rawArg)) {
    console.error(`Invalid mode "${rawArg}". Valid modes: ${validModes.join(', ')}`);
    process.exit(1);
  }

  printHeader(rawArg);

  let suitesToRun = [];

  if (rawArg === 'unit') {
    suitesToRun = [...UNIT_TEST_SUITES];
  } else if (rawArg === 'db') {
    // Synchronous Preflight Safety Check
    console.log('[PREFLIGHT] Validating environment & database safety guard...');
    try {
      const isolation = assertTestConfigIsolated();
      console.log(`[PREFLIGHT] Target database verified isolated: "${isolation.dbName}"`);
      console.log(`[PREFLIGHT] Test upload directory verified isolated: "${isolation.uploadDir}"\n`);
    } catch (err) {
      console.error('\n[PREFLIGHT CRITICAL FAIL] Safety guard aborted test execution.');
      console.error(`Reason: ${err.message}`);
      process.exit(1);
    }
    suitesToRun = [...DB_TEST_SUITES];
  } else if (rawArg === 'all') {
    // For "all", check preflight first
    console.log('[PREFLIGHT] Validating environment & database safety guard...');
    try {
      const isolation = assertTestConfigIsolated();
      console.log(`[PREFLIGHT] Target database verified isolated: "${isolation.dbName}"`);
      console.log(`[PREFLIGHT] Test upload directory verified isolated: "${isolation.uploadDir}"\n`);
    } catch (err) {
      console.error('\n[PREFLIGHT CRITICAL FAIL] Safety guard aborted test execution.');
      console.error(`Reason: ${err.message}`);
      process.exit(1);
    }
    suitesToRun = [...UNIT_TEST_SUITES, ...DB_TEST_SUITES];
  }

  const runnerStart = Date.now();
  const results = [];

  for (let i = 0; i < suitesToRun.length; i++) {
    const suite = suitesToRun[i];
    const result = runSuite(suite, i + 1, suitesToRun.length);
    results.push(result);

    // Fail-fast on unit tests when in "all" mode
    if (!result.passed && rawArg === 'all' && i < UNIT_TEST_SUITES.length) {
      console.error('[ABORT] Unit test failure detected. Skipping database integration suites.\n');
      break;
    }
  }

  const allPassed = printSummary(results, Date.now() - runnerStart);
  process.exit(allPassed ? 0 : 1);
}

main();

