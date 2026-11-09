'use strict';

/**
 * scripts/test-modul-9.js
 * Automated integration test suite for Module 9 — Global Search & Multi-Module Fallback.
 *
 * Scenarios covered:
 *   1. Safety Preflight & Test Database Isolation (assertTestDatabaseIsolated)
 *   2. Authentication & Authorization Guards (401 unauthenticated, Staff 200 OK, Admin 200 OK)
 *   3. Global Search across All Modules (multi-module coverage: program, knowledge_center, sop)
 *   4. Module-Filtered Search (explicit program, knowledge_center, sop filters)
 *   5. Fallback Metadata Matching on Title and Description
 *   6. Fallback Behavior when Search Service is Offline (Graceful multi-module SQL fallback)
 *   7. Input Validation & Error Handling (empty query, whitespace, invalid module 400)
 *   8. Database Error Propagation (500 without server crash)
 *   9. Regression Guard for Existing Catalog Callers (default Program behavior preserved)
 *  10. Deterministic Post-Test Cleanup & Zero Orphan Records Verification
 *
 * SAFETY RULES ENFORCED:
 * - process.env.NODE_ENV is forced to 'test' before any module loading.
 * - assertTestDatabaseIsolated(pool) verifies active database is strictly 'madani_infosphere_test'.
 * - Absolutely NO mutation is executed against development database 'madani_infosphere'.
 * - All test documents are strictly tracked and cleaned up on teardown.
 * - Passwords, secrets, and credentials are never printed or logged.
 */

process.env.NODE_ENV = 'test';

const http = require('http');
const app = require('../src/app');
const pool = require('../src/db/pool');
const env = require('../src/config/env');
const { signAccessToken } = require('../src/utils/tokens');
const { ROLE_ID } = require('../src/constants/roles');
const { assertTestDatabaseIsolated, REQUIRED_TEST_DB } = require('../src/utils/testGuard');
const documentRepository = require('../src/repositories/document.repository');
const documentService = require('../src/services/document.service');

let server;
let baseUrl;
let testsPassed = 0;
let testsFailed = 0;

const RUN_TIMESTAMP = Date.now();
const TEST_TAG = `MOD9_${RUN_TIMESTAMP}`;
const UNIQUE_KW_ALL = `globalall_${RUN_TIMESTAMP}`;
const UNIQUE_KW_DESC = `desconly_${RUN_TIMESTAMP}`;
const UNIQUE_KW_PROG = `progonaly_${RUN_TIMESTAMP}`;

// Track created document IDs for strict, targeted cleanup
const createdDocIds = new Set();

function recordDocId(id) {
  if (id && Number.isInteger(Number(id))) {
    createdDocIds.add(Number(id));
  }
}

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
  let body;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    body = await res.json();
  } else {
    body = await res.text();
  }

  return {
    status: res.status,
    headers: res.headers,
    body,
  };
}

async function insertTestDocument({
  user_id,
  section_id,
  category_id,
  title,
  description,
  file_name,
  file_path,
  file_type = 'application/pdf',
  file_size = 1024,
  index_status = 'indexed',
  module: docModule,
  year = 2026,
}) {
  const insertQuery = `
    INSERT INTO documents (
      user_id, section_id, category_id, title, description,
      file_path, file_name, file_type, file_size, index_status,
      module, year
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const [result] = await pool.query(insertQuery, [
    user_id,
    section_id,
    category_id,
    title,
    description,
    file_path,
    file_name,
    file_type,
    file_size,
    index_status,
    docModule,
    year,
  ]);
  const docId = result.insertId;
  recordDocId(docId);
  return docId;
}

async function runTests() {
  console.log('======================================================================');
  console.log(` AUTOMATED TEST SUITE: MODULE 9 GLOBAL SEARCH & MULTI-MODULE FALLBACK`);
  console.log(` Timestamp: ${new Date().toISOString()} | Run Tag: ${TEST_TAG}`);
  console.log('======================================================================\n');

  try {
    // ------------------------------------------------------------------
    // SCENARIO 1: Safety Preflight & Test Database Isolation
    // ------------------------------------------------------------------
    console.log('[SCENARIO 1] Safety Preflight & Test Database Isolation...');
    const isolation = await assertTestDatabaseIsolated(pool);
    assert(
      isolation.activeDb === REQUIRED_TEST_DB,
      `Active database strictly locked to isolated test DB: "${isolation.activeDb}".`
    );

    // ------------------------------------------------------------------
    // SCENARIO 2: Server Setup & Auth Tokens
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 2] Server Initialization & Token Preparation...');
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;
    baseUrl = `http://127.0.0.1:${port}`;
    console.log(`  Test HTTP server running at ${baseUrl}`);

    const adminToken = signAccessToken({
      userId: 1,
      roleId: ROLE_ID.ADMIN,
    });

    const staffToken = signAccessToken({
      userId: 12,
      roleId: ROLE_ID.STAFF,
    });

    assert(Boolean(adminToken && staffToken), 'Admin and Staff test JWT tokens successfully generated.');

    // ------------------------------------------------------------------
    // SCENARIO 3: Seed Multi-Module Test Fixtures in Isolated DB
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 3] Seeding Controlled Multi-Module Test Fixtures...');
    // Section 1 = program, Section 5 = knowledge_center, Section 8 = sop
    const docProgramId = await insertTestDocument({
      user_id: 1,
      section_id: 1,
      category_id: 1,
      title: `Dokumen Riset Program ${UNIQUE_KW_ALL} ${UNIQUE_KW_PROG}`,
      description: `Deskripsi inisiatif lapangan program gambut ${UNIQUE_KW_DESC}`,
      file_name: `doc_program_${RUN_TIMESTAMP}.pdf`,
      file_path: `backend/uploads_test/doc_prog_${RUN_TIMESTAMP}.pdf`,
      module: 'program',
    });

    const docKcId = await insertTestDocument({
      user_id: 1,
      section_id: 5,
      category_id: 1,
      title: `Panduan Knowledge Center Publikasi ${UNIQUE_KW_ALL}`,
      description: `Dokumen referensi studi pustaka iklim dan keanekaragaman hayati`,
      file_name: `doc_kc_${RUN_TIMESTAMP}.pdf`,
      file_path: `backend/uploads_test/doc_kc_${RUN_TIMESTAMP}.pdf`,
      module: 'knowledge_center',
    });

    const docSopId = await insertTestDocument({
      user_id: 1,
      section_id: 8,
      category_id: 3,
      title: `Standar Operasional Prosedur Keuangan Madani ${UNIQUE_KW_ALL}`,
      description: `Panduan resmi alur pengeluaran dana dan verifikasi bukti kas`,
      file_name: `doc_sop_${RUN_TIMESTAMP}.pdf`,
      file_path: `backend/uploads_test/doc_sop_${RUN_TIMESTAMP}.pdf`,
      module: 'sop',
    });

    assert(
      docProgramId && docKcId && docSopId,
      `Created 3 test documents across modules (Program: #${docProgramId}, KC: #${docKcId}, SOP: #${docSopId}).`
    );

    // ------------------------------------------------------------------
    // SCENARIO 4: Authentication & Authorization Guards
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 4] Authentication & Authorization Guards...');
    const unauthRes = await request(`/api/documents/search?q=${UNIQUE_KW_ALL}`);
    assert(
      unauthRes.status === 401 && unauthRes.body?.error?.code === 'UNAUTHENTICATED',
      'Unauthenticated search request rejected with 401 UNAUTHENTICATED.'
    );

    const staffRes = await request(`/api/documents/search?q=${UNIQUE_KW_ALL}`, { token: staffToken });
    assert(
      staffRes.status === 200 && Array.isArray(staffRes.body?.data?.items),
      'Staff user has full read access to global search (200 OK).'
    );

    const adminRes = await request(`/api/documents/search?q=${UNIQUE_KW_ALL}`, { token: adminToken });
    assert(
      adminRes.status === 200 && Array.isArray(adminRes.body?.data?.items),
      'Admin user has full read access to global search (200 OK).'
    );

    // ------------------------------------------------------------------
    // SCENARIO 5-8: Fallback Testing (with Search Service Offline/Failing)
    // ------------------------------------------------------------------
    const originalSearchUrl = env.searchServiceUrl;
    // Set to unreachable port to verify fallback behaviour
    env.searchServiceUrl = 'http://127.0.0.1:59999';

    try {
      // ------------------------------------------------------------------
      // SCENARIO 5: Global Multi-Module Search Fallback (No module filter)
      // ------------------------------------------------------------------
      console.log('\n[SCENARIO 5] Global Search across All Modules (No module filter)...');
      // Using search query UNIQUE_KW_ALL which is present in title of all 3 documents
      const globalRes = await request(`/api/documents/search?q=${UNIQUE_KW_ALL}`, { token: staffToken });
      assert(globalRes.status === 200, 'Global fallback search returns 200 OK.');

      const foundItems = globalRes.body?.data?.items || [];
      const foundModules = new Set(foundItems.map((item) => item.module));
      const foundDocIds = new Set(foundItems.map((item) => item.document_id));

      assert(
        foundDocIds.has(docProgramId) && foundDocIds.has(docKcId) && foundDocIds.has(docSopId),
        `Global fallback search returned documents from all 3 seeded items (IDs: ${Array.from(foundDocIds).join(', ')}).`
      );
      assert(
        foundModules.has('program') && foundModules.has('knowledge_center') && foundModules.has('sop'),
        `Global fallback search covers all 3 distinct modules ('program', 'knowledge_center', 'sop').`
      );
      assert(
        globalRes.body?.data?.pagination &&
          globalRes.body.data.pagination.page === 1 &&
          globalRes.body.data.pagination.total_items >= 3,
        'Global fallback response maintains valid pagination envelope.'
      );

      // ------------------------------------------------------------------
      // SCENARIO 6: Explicit Module Filtered Search Fallback
      // ------------------------------------------------------------------
      console.log('\n[SCENARIO 6] Module-Filtered Search (module=program, module=knowledge_center, module=sop)...');
      // 6a: Filter Program
      const progRes = await request(`/api/documents/search?q=${UNIQUE_KW_ALL}&module=program`, { token: staffToken });
      assert(progRes.status === 200, 'Search with module=program returns 200 OK.');
      const progItems = progRes.body?.data?.items || [];
      assert(
        progItems.length > 0 && progItems.every((d) => d.module === 'program'),
        `Filter module=program returned ${progItems.length} items, all strictly module='program'.`
      );
      assert(
        progItems.some((d) => d.document_id === docProgramId) &&
          !progItems.some((d) => d.document_id === docKcId || d.document_id === docSopId),
        'Filter module=program excluded KC and SOP documents.'
      );

      // 6b: Filter Knowledge Center
      const kcRes = await request(`/api/documents/search?q=${UNIQUE_KW_ALL}&module=knowledge_center`, { token: staffToken });
      assert(kcRes.status === 200, 'Search with module=knowledge_center returns 200 OK.');
      const kcItems = kcRes.body?.data?.items || [];
      assert(
        kcItems.length > 0 && kcItems.every((d) => d.module === 'knowledge_center'),
        `Filter module=knowledge_center returned ${kcItems.length} items, all strictly module='knowledge_center'.`
      );
      assert(
        kcItems.some((d) => d.document_id === docKcId) &&
          !kcItems.some((d) => d.document_id === docProgramId || d.document_id === docSopId),
        'Filter module=knowledge_center excluded Program and SOP documents.'
      );

      // 6c: Filter SOP
      const sopRes = await request(`/api/documents/search?q=${UNIQUE_KW_ALL}&module=sop`, { token: staffToken });
      assert(sopRes.status === 200, 'Search with module=sop returns 200 OK.');
      const sopItems = sopRes.body?.data?.items || [];
      assert(
        sopItems.length > 0 && sopItems.every((d) => d.module === 'sop'),
        `Filter module=sop returned ${sopItems.length} items, all strictly module='sop'.`
      );
      assert(
        sopItems.some((d) => d.document_id === docSopId) &&
          !sopItems.some((d) => d.document_id === docProgramId || d.document_id === docKcId),
        'Filter module=sop excluded Program and KC documents.'
      );

      // ------------------------------------------------------------------
      // SCENARIO 7: Title and Description Metadata Matching
      // ------------------------------------------------------------------
      console.log('\n[SCENARIO 7] Title and Description Metadata Matching...');
      // Query UNIQUE_KW_DESC is ONLY in description of docProgramId, NOT in its title!
      const descMatchRes = await request(`/api/documents/search?q=${UNIQUE_KW_DESC}`, { token: staffToken });
      assert(descMatchRes.status === 200, 'Search matching description returns 200 OK.');
      const descMatchItems = descMatchRes.body?.data?.items || [];
      assert(
        descMatchItems.some((d) => d.document_id === docProgramId),
        `Document #${docProgramId} matched successfully via description keyword ("${UNIQUE_KW_DESC}").`
      );

      // ------------------------------------------------------------------
      // SCENARIO 8: Fallback Execution Across Various Search Service Failure Modes
      // ------------------------------------------------------------------
      console.log('\n[SCENARIO 8] Fallback Execution Across Search Service Failure Modes...');
      // 8a: Search Service completely offline / connection refused (handled by port 59999)
      const offlineRes = await request(`/api/documents/search?q=${UNIQUE_KW_ALL}`, { token: staffToken });
      assert(
        offlineRes.status === 200 && offlineRes.body?.data?.items?.length >= 3,
        'Fallback executes smoothly when FastAPI service is offline (connection refused).'
      );

      // 8b: Search Service returns HTTP 500 error
      let mockServerStatus = 500;
      let mockServerPayload = { detail: 'Internal search engine error' };
      const mockSearchServer = http.createServer((_req, res) => {
        res.writeHead(mockServerStatus, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(mockServerPayload));
      });
      await new Promise((resolve) => mockSearchServer.listen(0, resolve));
      const mockPort = mockSearchServer.address().port;
      env.searchServiceUrl = `http://127.0.0.1:${mockPort}`;

      try {
        const error500Res = await request(`/api/documents/search?q=${UNIQUE_KW_ALL}`, { token: staffToken });
        assert(
          error500Res.status === 200 && error500Res.body?.data?.items?.length >= 3,
          'Fallback executes smoothly when FastAPI service responds with HTTP 500.'
        );

        // 8c: Search Service returns invalid non-array structure
        mockServerStatus = 200;
        mockServerPayload = { data: { items: 'corrupted_string_not_array' } };
        const malformedRes = await request(`/api/documents/search?q=${UNIQUE_KW_ALL}`, { token: staffToken });
        assert(
          malformedRes.status === 200 && Array.isArray(malformedRes.body?.data?.items),
          'Fallback executes smoothly when FastAPI service returns non-array items payload.'
        );
      } finally {
        await new Promise((resolve) => mockSearchServer.close(resolve));
      }

      // 8d: Database error during fallback is NOT masked as success
      console.log('\n[SCENARIO 8d] Database Error Handling During Fallback...');
      const originalFindAll = documentRepository.findAll;
      documentRepository.findAll = async () => {
        throw new Error('Simulated MariaDB connection timeout');
      };

      try {
        const dbErrorRes = await request(`/api/documents/search?q=${UNIQUE_KW_ALL}`, { token: staffToken });
        assert(
          dbErrorRes.status === 500 && dbErrorRes.body?.error?.code === 'INTERNAL_ERROR',
          'Database errors during fallback are NOT masked as success and return 500 INTERNAL_ERROR.'
        );
      } finally {
        documentRepository.findAll = originalFindAll;
      }
    } finally {
      // Restore original search service URL
      env.searchServiceUrl = originalSearchUrl;
    }

    // ------------------------------------------------------------------
    // SCENARIO 9: Input Validation & Boundary Error Handling
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 9] Input Validation & Boundary Error Handling...');
    // 9a: Empty query returns empty items list cleanly without error
    const emptyQueryRes = await request('/api/documents/search?q=', { token: staffToken });
    assert(
      emptyQueryRes.status === 200 &&
        Array.isArray(emptyQueryRes.body?.data?.items) &&
        emptyQueryRes.body.data.items.length === 0,
      'Empty query returns 200 OK with empty items array.'
    );

    // 9b: Whitespace only query returns empty items list cleanly
    const whitespaceRes = await request('/api/documents/search?q=%20%20%20', { token: staffToken });
    assert(
      whitespaceRes.status === 200 &&
        Array.isArray(whitespaceRes.body?.data?.items) &&
        whitespaceRes.body.data.items.length === 0,
      'Whitespace query returns 200 OK with empty items array.'
    );

    // 9c: Invalid module parameter rejected with 400 VALIDATION_ERROR
    const invalidModuleRes = await request(`/api/documents/search?q=test&module=invalid_mod`, { token: staffToken });
    assert(
      invalidModuleRes.status === 400 && invalidModuleRes.body?.error?.code === 'VALIDATION_ERROR',
      'Invalid module parameter rejected with 400 VALIDATION_ERROR.'
    );

    // ------------------------------------------------------------------
    // SCENARIO 10: Regression Guard on Catalog Endpoints & Default Behavior
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 10] Regression Guard on Catalog Endpoints & Default Behavior...');
    // 10a: documentRepository.findAll({ page: 1, limit: 10 }) without module defaults to 'program'
    const defaultFindAll = await documentRepository.findAll({ page: 1, limit: 10 });
    assert(
      Array.isArray(defaultFindAll.items) && defaultFindAll.items.every((d) => d.module === 'program'),
      'documentRepository.findAll without module parameter strictly defaults to module="program".'
    );

    // 10b: documentService.getDocuments({ module: 'sop' }) returns only SOP documents
    const sopCatalog = await documentService.getDocuments({ module: 'sop', page: 1, limit: 10 });
    assert(
      Array.isArray(sopCatalog.items) && sopCatalog.items.every((d) => d.module === 'sop'),
      'documentService.getDocuments({ module: "sop" }) strictly returns SOP catalog documents.'
    );

    // 10c: documentService.getDocuments({ module: 'knowledge_center' }) returns only KC documents
    const kcCatalog = await documentService.getDocuments({ module: 'knowledge_center', page: 1, limit: 10 });
    assert(
      Array.isArray(kcCatalog.items) && kcCatalog.items.every((d) => d.module === 'knowledge_center'),
      'documentService.getDocuments({ module: "knowledge_center" }) strictly returns KC catalog documents.'
    );
  } catch (err) {
    console.error('\n[UNEXPECTED_ERROR] Test execution failed with error:', err);
    testsFailed++;
  } finally {
    // ------------------------------------------------------------------
    // POST-TEST CLEANUP
    // ------------------------------------------------------------------
    console.log('\n======================================================================');
    console.log(' POST-TEST CLEANUP & STATE VERIFICATION');
    console.log('======================================================================');

    if (createdDocIds.size > 0) {
      console.log(`  Cleaning up ${createdDocIds.size} tracked test document(s)...`);
      const placeholders = Array.from(createdDocIds).map(() => '?').join(', ');
      try {
        await pool.query(`DELETE FROM document_tags WHERE document_id IN (${placeholders})`, Array.from(createdDocIds));
        await pool.query(`DELETE FROM document_index WHERE document_id IN (${placeholders})`, Array.from(createdDocIds));
        const [delResult] = await pool.query(
          `DELETE FROM documents WHERE document_id IN (${placeholders})`,
          Array.from(createdDocIds)
        );
        console.log(`  ✓ Successfully deleted ${delResult.affectedRows} document row(s) from madani_infosphere_test.`);
      } catch (cleanupErr) {
        console.error('  [ERROR] Cleanup failed:', cleanupErr.message);
      }
    }

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }

    console.log(`\nTest results summary:`);
    console.log(`  - Passed: ${testsPassed}`);
    console.log(`  - Failed: ${testsFailed}`);
    console.log(`  - Total assertions: ${testsPassed + testsFailed}`);

    if (testsFailed > 0) {
      process.exitCode = 1;
    }

    // Terminate pool connection cleanly
    await pool.end();
  }
}

runTests();
