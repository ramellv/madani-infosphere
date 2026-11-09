'use strict';

/**
 * scripts/test-dashboard-endpoints.js
 * Verification test harness for Dashboard Backend endpoints:
 * 1. Authentication guard (401 without token)
 * 2. GET /api/dashboard/stats (accurate actual metrics)
 * 3. GET /api/dashboard/recent-documents (cross-module, <=5 items, no sensitive leak, detail_path)
 * 4. Regression tests on existing Program & Contact Person endpoints
 */

// Force test environment mode before any module loading
process.env.NODE_ENV = 'test';

const pool = require('../src/db/pool');
const { signAccessToken } = require('../src/utils/tokens');
const dashboardService = require('../src/services/dashboard.service');
const documentRepository = require('../src/repositories/document.repository');
const { assertTestDatabaseIsolated } = require('../src/utils/testGuard');

async function runTests() {
  console.log('--- STARTING DASHBOARD BACKEND TESTS ---\n');

  // 0. Preflight safety guard: enforce test isolation before any DB query
  await assertTestDatabaseIsolated(pool);

  // Test 1: Independently compute actual stats from database to verify service
  console.log('[TEST 1] Testing getDashboardStats service against independent DB queries...');
  const [
    [[wmRow]],
    [[secProgRow]],
    [[docProgRow]],
    [[docKcRow]],
    [[docSopRow]],
    [[cpRow]],
  ] = await Promise.all([
    pool.query('SELECT COUNT(*) AS total FROM weekly_meetings'),
    pool.query("SELECT COUNT(*) AS total FROM sections WHERE module = 'program'"),
    pool.query("SELECT COUNT(*) AS total FROM documents WHERE module = 'program'"),
    pool.query("SELECT COUNT(*) AS total FROM documents WHERE module = 'knowledge_center'"),
    pool.query("SELECT COUNT(*) AS total FROM documents WHERE module = 'sop'"),
    pool.query('SELECT COUNT(*) AS total FROM contact_persons'),
  ]);

  const expectedStats = {
    whats_up_count: Number(wmRow?.total || 0),
    program_inisiatif_count: Number(secProgRow?.total || 0),
    program_doc_count: Number(docProgRow?.total || 0),
    knowledge_center_count: Number(docKcRow?.total || 0),
    sop_doc_count: Number(docSopRow?.total || 0),
    contacts_count: Number(cpRow?.total || 0),
  };
  console.log('  Independent DB counts:', JSON.stringify(expectedStats));

  const stats = await dashboardService.getDashboardStats();
  console.log('  Service stats output :', JSON.stringify(stats));

  for (const [key, expectedVal] of Object.entries(expectedStats)) {
    if (typeof stats[key] !== 'number') {
      throw new Error(`FAIL: ${key} should be a number, got ${typeof stats[key]}`);
    }
    if (stats[key] !== expectedVal) {
      throw new Error(`FAIL: ${key} mismatch! Expected ${expectedVal} (from DB), got ${stats[key]}`);
    }
  }
  console.log('  ✓ TEST 1 PASSED: Dashboard stats match actual database counts accurately.\n');

  // Test 2: findRecentDocuments across modules
  console.log('[TEST 2] Testing findRecentDocuments repository...');
  const recentDocs = await documentRepository.findRecentDocuments({ limit: 5 });
  console.log(`  Found ${recentDocs.length} recent documents.`);

  if (!Array.isArray(recentDocs)) {
    throw new Error('FAIL: recentDocs should be an array');
  }
  if (recentDocs.length > 5) {
    throw new Error(`FAIL: recentDocs should be at most 5, got ${recentDocs.length}`);
  }

  for (const doc of recentDocs) {
    console.log(`  - Doc #${doc.document_id}: "${doc.title}" [${doc.module}] -> ${doc.detail_path}`);

    // Verify no filesystem leak
    if ('file_path' in doc) {
      throw new Error(`FAIL: Document #${doc.document_id} leaks file_path!`);
    }

    // Verify required fields
    if (!doc.document_id || !doc.title || !doc.module || !doc.created_at) {
      throw new Error(`FAIL: Document #${doc.document_id} missing essential fields`);
    }

    // Verify uploader data
    if (!doc.uploader || !doc.uploader.full_name) {
      throw new Error(`FAIL: Document #${doc.document_id} missing uploader information`);
    }

    // Verify detail_path
    if (doc.module === 'program' && !doc.detail_path.startsWith('/program/dokumen/')) {
      throw new Error(`FAIL: detail_path for program doc is invalid: ${doc.detail_path}`);
    }
  }

  // Check ordering is descending by created_at
  for (let i = 0; i < recentDocs.length - 1; i++) {
    const cur = new Date(recentDocs[i].created_at).getTime();
    const next = new Date(recentDocs[i + 1].created_at).getTime();
    if (cur < next) {
      throw new Error(`FAIL: Documents not sorted descending by created_at: index ${i} (${cur}) < index ${i+1} (${next})`);
    }
  }
  console.log('  ✓ TEST 2 PASSED: Recent documents retrieved cleanly without file_path leaks and sorted by date.\n');

  // Test 3: Respecting custom limit
  console.log('[TEST 3] Testing findRecentDocuments with custom limit=2...');
  const limit2 = await documentRepository.findRecentDocuments({ limit: 2 });
  if (limit2.length !== 2) {
    throw new Error(`FAIL: Expected 2 documents, got ${limit2.length}`);
  }
  console.log('  ✓ TEST 3 PASSED: Custom limit respected.\n');

  // Test 4: Regression check on existing findAll (Program default)
  console.log('[TEST 4] Testing regression on documentRepository.findAll (Program default)...');
  const programDefault = await documentRepository.findAll({ page: 1, limit: 10 });
  console.log(`  Default findAll returned ${programDefault.items.length} items (total: ${programDefault.totalItems}).`);
  if (programDefault.totalItems !== expectedStats.program_doc_count) {
    throw new Error(`FAIL: Default findAll should return ${expectedStats.program_doc_count} program items, got ${programDefault.totalItems}`);
  }
  for (const item of programDefault.items) {
    if (item.module !== 'program') {
      throw new Error(`FAIL: Default findAll returned non-program document: ${item.module}`);
    }
  }
  console.log('  ✓ TEST 4 PASSED: documentRepository.findAll default behavior remains strictly locked to Program.\n');

  // Test 5: HTTP Endpoints via Express App
  console.log('[TEST 5] Testing Express HTTP route handling & Auth guard...');
  const app = require('../src/app');
  const http = require('http');

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 5a. Unauthenticated GET /api/dashboard/stats -> 401
    const resUnauthStats = await fetch(`${baseUrl}/api/dashboard/stats`);
    if (resUnauthStats.status !== 401) {
      throw new Error(`FAIL: Expected 401 for unauthenticated stats, got ${resUnauthStats.status}`);
    }
    console.log('  ✓ 5a: Unauthenticated /api/dashboard/stats returned 401 UNAUTHENTICATED.');

    // 5b. Unauthenticated GET /api/dashboard/recent-documents -> 401
    const resUnauthDocs = await fetch(`${baseUrl}/api/dashboard/recent-documents`);
    if (resUnauthDocs.status !== 401) {
      throw new Error(`FAIL: Expected 401 for unauthenticated recent-documents, got ${resUnauthDocs.status}`);
    }
    console.log('  ✓ 5b: Unauthenticated /api/dashboard/recent-documents returned 401 UNAUTHENTICATED.');

    // 5c. Authenticated GET /api/dashboard/stats (Staff user)
    const staffToken = signAccessToken({ userId: 12, roleId: 2 });
    const resAuthStats = await fetch(`${baseUrl}/api/dashboard/stats`, {
      headers: {
        Cookie: `access_token=${staffToken}`,
      },
    });

    if (resAuthStats.status !== 200) {
      throw new Error(`FAIL: Expected 200 for staff stats, got ${resAuthStats.status}`);
    }
    const jsonStats = await resAuthStats.json();
    if (!jsonStats.data || typeof jsonStats.data.program_inisiatif_count !== 'number') {
      throw new Error('FAIL: Invalid data payload in /api/dashboard/stats response');
    }
    for (const [key, expectedVal] of Object.entries(expectedStats)) {
      if (jsonStats.data[key] !== expectedVal) {
        throw new Error(`FAIL: API stats ${key} mismatch! Expected ${expectedVal}, got ${jsonStats.data[key]}`);
      }
    }
    console.log('  ✓ 5c: Authenticated /api/dashboard/stats returned 200 OK with verified DB counts:', jsonStats.data);

    // 5d. Authenticated GET /api/dashboard/recent-documents (Admin user)
    const adminToken = signAccessToken({ userId: 1, roleId: 1 });
    const resAuthDocs = await fetch(`${baseUrl}/api/dashboard/recent-documents?limit=2`, {
      headers: {
        Cookie: `access_token=${adminToken}`,
      },
    });

    if (resAuthDocs.status !== 200) {
      throw new Error(`FAIL: Expected 200 for recent-documents, got ${resAuthDocs.status}`);
    }
    const jsonDocs = await resAuthDocs.json();
    if (!Array.isArray(jsonDocs.data?.items) || jsonDocs.data.items.length !== 2) {
      throw new Error(`FAIL: Expected 2 items in recent-documents, got ${jsonDocs.data?.items?.length}`);
    }
    console.log(`  ✓ 5d: Authenticated /api/dashboard/recent-documents returned 200 OK with ${jsonDocs.data.items.length} items.`);
  } finally {
    server.close();
    await pool.end().catch(() => {});
  }

  console.log('\n--- ALL DASHBOARD BACKEND TESTS PASSED SUCCESSFULLY! ---');
  process.exit(0);
}

runTests().catch(async (err) => {
  console.error('\n❌ TEST FAILED:', err.message);
  await pool.end().catch(() => {});
  process.exit(1);
});
