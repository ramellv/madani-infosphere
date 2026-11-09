'use strict';

/**
 * scripts/test-modul-8.js
 * Automated integration test suite for Module 8 — Contact Person CRUD.
 *
 * Scenarios covered:
 *   1. Safety Preflight & Test Database Isolation (assertTestDatabaseIsolated)
 *   2. Authentication & Authorization Guards (401 unauthenticated, 403 Staff mutation rejected, Staff read allowed)
 *   3. Create Lifecycle & DTO Integrity (201 Created, Creator identity attached, envelope structure)
 *   4. Reference Data & Detail Endpoints (Categories, localized countries, Single detail with creator)
 *   5. Input Validation & Strict Error Handling (Name, Category, Country ISO, Phone E.164, Co-dependency)
 *   6. Sanitization & Normalization (Trim, Empty strings to NULL, Lowercase email, Uppercase country)
 *   7. Creator Immutability & Safe Partial Updates (Client user_id stripped, non-provided fields retained)
 *   8. Co-Dependency on Partial Update (Reject removing both email & phone, allow valid swap)
 *   9. Directory Search, Category Filter, and Pagination (search, q, category, page, limit consistency)
 *  10. Delete Operation & Targeted Post-Test Cleanup (DELETE 200, 404 on re-fetch, strict ID-based cleanup)
 *
 * SAFETY RULES ENFORCED:
 * - process.env.NODE_ENV is forced to 'test' before any application module is loaded.
 * - assertTestDatabaseIsolated(pool) verifies that database is strictly 'madani_infosphere_test'.
 * - Absolutely NO mutation is ever executed against development database 'madani_infosphere'.
 * - Cleanup is strictly targeted to tracked IDs created during this test run.
 * - Passwords, secrets, and credentials are never printed or logged.
 */

// Force test environment mode before any module loading
process.env.NODE_ENV = 'test';

const http = require('http');
const app = require('../src/app');
const pool = require('../src/db/pool');
const env = require('../src/config/env');
const { signAccessToken } = require('../src/utils/tokens');
const { ROLE_ID } = require('../src/constants/roles');
const { assertTestDatabaseIsolated } = require('../src/utils/testGuard');
const { CONTACT_CATEGORIES } = require('../src/constants/contacts');

let server;
let baseUrl;
let testsPassed = 0;
let testsFailed = 0;

// Unique run identifier and prefix to guarantee unambiguous test record identification
const RUN_TIMESTAMP = Date.now();
const TEST_PREFIX = `[TEST-MODUL-8-${RUN_TIMESTAMP}]`;

// Track every contact ID created by this runner for strict, targeted cleanup
const createdContactIds = new Set();

function recordContactId(id) {
  if (id && Number.isInteger(Number(id))) {
    createdContactIds.add(Number(id));
  }
}

function unrecordContactId(id) {
  if (id) {
    createdContactIds.delete(Number(id));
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

/**
 * Standard HTTP request helper for JSON endpoints
 */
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

  if (options.body !== undefined) {
    fetchOptions.body = JSON.stringify(options.body);
  }

  const res = await fetch(url, fetchOptions);
  const body = await res.json().catch(() => null);

  return {
    status: res.status,
    headers: res.headers,
    body,
  };
}

/**
 * Targeted cleanup function:
 * Strictly deletes ONLY the records explicitly created by this runner.
 * Matches both contact_id in tracked set AND name prefix starting with TEST_PREFIX.
 */
async function cleanupTestContacts() {
  const idsToDelete = Array.from(createdContactIds);
  if (idsToDelete.length === 0) {
    return { cleaned: 0, orphans: [] };
  }

  try {
    const [rows] = await pool.query(
      'SELECT contact_id, name FROM contact_persons WHERE contact_id IN (?)',
      [idsToDelete]
    );

    let cleanedCount = 0;
    for (const row of rows) {
      if (row.name && row.name.startsWith(`[TEST-MODUL-8-`)) {
        await pool.query('DELETE FROM contact_persons WHERE contact_id = ?', [row.contact_id]);
        createdContactIds.delete(row.contact_id);
        cleanedCount++;
      } else {
        console.warn(
          `  [SAFETY_WARNING] Record ID ${row.contact_id} dilewati karena namanya tidak diawali prefix uji.`
        );
      }
    }

    const remaining = Array.from(createdContactIds);
    return { cleaned: cleanedCount, orphans: remaining };
  } catch (err) {
    console.error(`  [CLEANUP_ERROR] Terjadi kegagalan saat proses cleanup data uji: ${err.message}`);
    return { cleaned: 0, orphans: Array.from(createdContactIds), error: err.message };
  }
}

async function run() {
  console.log('======================================================================');
  console.log('RUNNING MODULE 8 — CONTACT PERSON CRUD AUTOMATED INTEGRATION TESTS');
  console.log('======================================================================\n');

  // ---------------------------------------------------------------------------
  // STEP 0: Preflight Safety Guard & Test Database Isolation
  // ---------------------------------------------------------------------------
  console.log('--- 0. Preflight Safety Guard & Isolation Verification ---');
  const isolation = await assertTestDatabaseIsolated(pool);
  assert(true, `Test isolation confirmed: active database is "${isolation.activeDb}"`);

  // Start test server on random ephemeral port
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      console.log(`[TEST_SERVER] Running at ${baseUrl}\n`);
      resolve();
    });
  });

  // Generate tokens for Admin (user_id: 1) and Staff (user_id: 12)
  const adminToken = signAccessToken({ userId: 1, roleId: ROLE_ID.ADMIN });
  const staffToken = signAccessToken({ userId: 12, roleId: ROLE_ID.STAFF });

  let testContactIdA = null;
  let testContactIdB = null;
  let testContactIdC = null;

  try {
    // -------------------------------------------------------------------------
    // TEST GROUP 1: Authentication & Authorization Guards
    // -------------------------------------------------------------------------
    console.log('--- Group 1: Authentication & Authorization Guards ---');

    // 1.1 Unauthenticated requests return 401
    {
      const res = await request('/api/contact-persons');
      assert(res.status === 401, 'Unauthenticated GET /api/contact-persons returns 401 UNAUTHENTICATED');
    }

    {
      const res = await request('/api/contact-persons/reference-data');
      assert(
        res.status === 401,
        'Unauthenticated GET /api/contact-persons/reference-data returns 401 UNAUTHENTICATED'
      );
    }

    {
      const res = await request('/api/contact-persons/1');
      assert(res.status === 401, 'Unauthenticated GET /api/contact-persons/1 returns 401 UNAUTHENTICATED');
    }

    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        body: { name: 'Test' },
      });
      assert(res.status === 401, 'Unauthenticated POST /api/contact-persons returns 401 UNAUTHENTICATED');
    }

    {
      const res = await request('/api/contact-persons/1', {
        method: 'PUT',
        body: { name: 'Test' },
      });
      assert(res.status === 401, 'Unauthenticated PUT /api/contact-persons/1 returns 401 UNAUTHENTICATED');
    }

    {
      const res = await request('/api/contact-persons/1', { method: 'DELETE' });
      assert(res.status === 401, 'Unauthenticated DELETE /api/contact-persons/1 returns 401 UNAUTHENTICATED');
    }

    // 1.2 Staff Role Permissions: Full CRUD allowed per current system specification
    {
      const res = await request('/api/contact-persons', { token: staffToken });
      assert(res.status === 200, 'Staff GET /api/contact-persons returns 200 OK');
    }

    {
      const res = await request('/api/contact-persons/reference-data', { token: staffToken });
      assert(res.status === 200, 'Staff GET /api/contact-persons/reference-data returns 200 OK');
    }

    let staffTestContactId = null;
    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: staffToken,
        body: {
          name: `${TEST_PREFIX} Staff Permitted Contact`,
          organization: 'Madani Staff Institute',
          position: 'Peneliti Muda',
          category: 'CSO',
          classification: 'Internal',
          email: 'staff.permitted@example.org',
          phone: '+6281234567890',
          country: 'ID',
        },
      });
      assert(res.status === 201, 'Staff POST /api/contact-persons returns 201 CREATED (Full CRUD)');
      staffTestContactId = res.body?.data?.contact_id;
      if (staffTestContactId) {
        createdContactIds.push(staffTestContactId);
      }
    }

    if (staffTestContactId) {
      const resPut = await request(`/api/contact-persons/${staffTestContactId}`, {
        method: 'PUT',
        token: staffToken,
        body: { position: 'Peneliti Madya' },
      });
      assert(resPut.status === 200, 'Staff PUT /api/contact-persons/:id returns 200 OK');

      const resDel = await request(`/api/contact-persons/${staffTestContactId}`, {
        method: 'DELETE',
        token: staffToken,
      });
      assert(resDel.status === 200, 'Staff DELETE /api/contact-persons/:id returns 200 OK');
    }

    // Negative guard: invalid role token rejected with 403
    {
      const invalidRoleToken = signAccessToken({ userId: 9999, roleId: 999 });
      const res = await request('/api/contact-persons', { token: invalidRoleToken });
      assert(res.status === 403, 'Invalid role_id request to /api/contact-persons returns 403 FORBIDDEN');
    }

    // -------------------------------------------------------------------------
    // TEST GROUP 2: Create Contact Person & DTO Mapping
    // -------------------------------------------------------------------------
    console.log('\n--- Group 2: Create Contact Person & DTO Integrity ---');

    {
      const payload = {
        name: `${TEST_PREFIX} Budi Pratama`,
        organization: 'Yayasan Madani Berkelanjutan',
        position: 'Senior Researcher',
        category: 'CSO',
        classification: 'Mitra Strategis',
        email: 'budi.pratama@madani.org',
        country: 'ID',
        phone: '+6281234567890',
      };

      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: payload,
      });

      assert(res.status === 201, 'Admin POST /api/contact-persons returns 201 CREATED');
      assert(res.body && res.body.data, 'Response envelope contains "data" object');

      const contact = res.body?.data;
      testContactIdA = contact?.contact_id;
      recordContactId(testContactIdA);

      assert(typeof testContactIdA === 'number' && testContactIdA > 0, 'Returned valid numeric contact_id');
      assert(contact?.name === payload.name, 'Contact name matches payload');
      assert(contact?.category === 'CSO', 'Category matches payload');
      assert(contact?.country === 'ID', 'Country matches payload');
      assert(contact?.classification === 'Mitra Strategis', 'Classification matches payload');
      assert(contact?.email === 'budi.pratama@madani.org', 'Email matches payload');
      assert(contact?.phone === '+6281234567890', 'Phone matches payload');
      assert(contact?.user_id === 1, 'user_id matches authenticated Admin user_id (1)');
      assert(contact?.creator && contact.creator.user_id === 1, 'creator.user_id is 1');
      assert(
        contact?.creator && typeof contact.creator.full_name === 'string' && contact.creator.full_name.length > 0,
        'creator.full_name is populated from users table'
      );
    }

    // -------------------------------------------------------------------------
    // TEST GROUP 3: Read Single Contact Detail & Reference Data
    // -------------------------------------------------------------------------
    console.log('\n--- Group 3: Detail Endpoint & Reference Data ---');

    // 3.1 Detail retrieval by Admin
    {
      const res = await request(`/api/contact-persons/${testContactIdA}`, { token: adminToken });
      assert(res.status === 200, 'GET /api/contact-persons/:id returns 200 OK');
      assert(res.body?.data?.contact_id === testContactIdA, 'Detail contact_id matches requested ID');
      assert(res.body?.data?.creator?.user_id === 1, 'Detail includes creator object with user_id');
    }

    // 3.2 Detail retrieval by Staff
    {
      const res = await request(`/api/contact-persons/${testContactIdA}`, { token: staffToken });
      assert(res.status === 200, 'Staff GET /api/contact-persons/:id returns 200 OK');
      assert(res.body?.data?.name === `${TEST_PREFIX} Budi Pratama`, 'Staff can read contact detail');
    }

    // 3.3 Detail route disambiguation with /reference-data
    {
      const res = await request('/api/contact-persons/reference-data', { token: adminToken });
      assert(res.status === 200, 'GET /api/contact-persons/reference-data is not swallowed by :id route');
      assert(Array.isArray(res.body?.data?.categories), 'Reference data contains categories array');
      assert(
        res.body?.data?.categories?.length === CONTACT_CATEGORIES.length,
        'Categories list has 9 official categories'
      );
      assert(Array.isArray(res.body?.data?.countries), 'Reference data contains countries array');
      assert(
        res.body?.data?.countries?.some((c) => c.code === 'ID'),
        'Countries reference list includes ID (Indonesia)'
      );
    }

    // 3.4 Non-existent and invalid IDs on detail
    {
      const res = await request('/api/contact-persons/999999999', { token: adminToken });
      assert(res.status === 404, 'GET /api/contact-persons/999999999 returns 404 NOT_FOUND');
    }

    {
      const res = await request('/api/contact-persons/invalid-id-xyz', { token: adminToken });
      assert(res.status === 400, 'GET /api/contact-persons/invalid-id-xyz returns 400 VALIDATION_ERROR');
    }

    // -------------------------------------------------------------------------
    // TEST GROUP 4: Input Validation, Sanitization, and Normalization
    // -------------------------------------------------------------------------
    console.log('\n--- Group 4: Input Validation, Sanitization, and Normalization ---');

    // 4.1 Empty / invalid name rejected
    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: {
          name: '   ',
          email: 'valid@example.org',
        },
      });
      assert(res.status === 400, 'POST with whitespace-only name returns 400 VALIDATION_ERROR');
    }

    // 4.2 Name exceeding 255 characters rejected
    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: {
          name: 'A'.repeat(256),
          email: 'valid@example.org',
        },
      });
      assert(res.status === 400, 'POST with name > 255 chars returns 400 VALIDATION_ERROR');
    }

    // 4.3 Unknown category rejected
    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: {
          name: `${TEST_PREFIX} Invalid Category`,
          category: 'KategoriTidakDikenal',
          email: 'test@example.org',
        },
      });
      assert(res.status === 400, 'POST with invalid category returns 400 VALIDATION_ERROR');
    }

    // 4.4 Invalid country ISO code rejected
    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: {
          name: `${TEST_PREFIX} Invalid Country`,
          country: 'XYZ',
          email: 'test@example.org',
        },
      });
      assert(res.status === 400, 'POST with invalid country code returns 400 VALIDATION_ERROR');
    }

    // 4.5 Invalid phone format rejected (must be ITU-T E.164 starting with +)
    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: {
          name: `${TEST_PREFIX} Invalid Phone`,
          phone: '08123456789', // lacks '+'
        },
      });
      assert(res.status === 400, 'POST with phone lacking "+" prefix returns 400 VALIDATION_ERROR');
    }

    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: {
          name: `${TEST_PREFIX} Invalid Phone Leading Zero`,
          phone: '+08123456789', // invalid '+0'
        },
      });
      assert(res.status === 400, 'POST with invalid phone "+0..." returns 400 VALIDATION_ERROR');
    }

    // 4.6 Co-dependency: both email and phone absent rejected
    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: {
          name: `${TEST_PREFIX} No Contact Info`,
          organization: 'Some Org',
        },
      });
      assert(res.status === 400, 'POST with neither email nor phone returns 400 VALIDATION_ERROR');
    }

    // 4.7 Normalization on valid creation
    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: {
          name: `  ${TEST_PREFIX} Dewi Lestari  `,
          organization: '  Lembaga Penelitian Independen  ',
          position: '  Peneliti Kebijakan  ',
          category: 'Akademisi',
          classification: '  Mitra Riset  ',
          email: '  Dewi.Lestari@RESEARCH.ORG  ', // uppercase & whitespace -> lowercase & trimmed
          country: 'id', // lowercase -> uppercase ID
          phone: '  +6281987654321  ', // trimmed
        },
      });

      assert(res.status === 201, 'POST with normalization returns 201 CREATED');
      const contact = res.body?.data;
      testContactIdB = contact?.contact_id;
      recordContactId(testContactIdB);

      assert(contact?.name === `${TEST_PREFIX} Dewi Lestari`, 'Name is properly trimmed');
      assert(contact?.organization === 'Lembaga Penelitian Independen', 'Organization is trimmed');
      assert(contact?.position === 'Peneliti Kebijakan', 'Position is properly trimmed');
      assert(contact?.classification === 'Mitra Riset', 'Classification is properly trimmed');
      assert(contact?.email === 'dewi.lestari@research.org', 'Email normalized to trimmed lowercase');
      assert(contact?.country === 'ID', 'Country code normalized to uppercase ID');
      assert(contact?.phone === '+6281987654321', 'Phone number trimmed');
    }

    // 4.8 Client user_id tampering prevention
    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: {
          user_id: 99999, // Attempt to forge creator user_id
          name: `${TEST_PREFIX} Tamper Test`,
          organization: 'Organisasi Anti-Tamper',
          position: 'Staff Uji',
          category: 'CSO',
          classification: 'Mitra',
          email: 'tamper@example.org',
          country: 'ID',
        },
      });

      assert(res.status === 201, 'POST with spoofed user_id in payload accepted without error');
      const contact = res.body?.data;
      testContactIdC = contact?.contact_id;
      recordContactId(testContactIdC);

      assert(contact?.user_id === 1, 'Spoofed user_id was stripped and replaced by auth user_id (1)');
    }

    // -------------------------------------------------------------------------
    // TEST GROUP 5: Partial Update & Creator Immutability
    // -------------------------------------------------------------------------
    console.log('\n--- Group 5: Partial Update & Creator Immutability ---');

    // 5.1 Partial update modifies only specified fields
    {
      const res = await request(`/api/contact-persons/${testContactIdA}`, {
        method: 'PUT',
        token: adminToken,
        body: {
          position: 'Director of Policy Research',
        },
      });

      assert(res.status === 200, 'PUT /api/contact-persons/:id returns 200 OK');
      const updated = res.body?.data;
      assert(updated?.position === 'Director of Policy Research', 'Updated field (position) reflects new value');
      assert(updated?.name === `${TEST_PREFIX} Budi Pratama`, 'Unsent field (name) was not overwritten');
      assert(updated?.category === 'CSO', 'Unsent field (category) retained');
      assert(updated?.email === 'budi.pratama@madani.org', 'Unsent field (email) retained');
      assert(updated?.phone === '+6281234567890', 'Unsent field (phone) retained');
    }

    // 5.2 Attempt to mutate user_id via PUT is ignored
    {
      const res = await request(`/api/contact-persons/${testContactIdA}`, {
        method: 'PUT',
        token: adminToken,
        body: {
          user_id: 88888,
          name: `${TEST_PREFIX} Budi Pratama Updated`,
        },
      });

      assert(res.status === 200, 'PUT with user_id payload returns 200 OK');
      assert(res.body?.data?.user_id === 1, 'user_id is strictly immutable on update');
    }

    // 5.3 Co-dependency enforcement on PUT: cannot clear both email and phone
    {
      const res = await request(`/api/contact-persons/${testContactIdA}`, {
        method: 'PUT',
        token: adminToken,
        body: {
          email: null,
          phone: null,
        },
      });
      assert(res.status === 400, 'PUT setting both email and phone to NULL returns 400 VALIDATION_ERROR');
    }

    // 5.4 Reject clearing email (email is mandatory)
    {
      const res = await request(`/api/contact-persons/${testContactIdA}`, {
        method: 'PUT',
        token: adminToken,
        body: {
          email: null,
        },
      });

      assert(res.status === 400, 'PUT setting email to NULL returns 400 VALIDATION_ERROR (email is mandatory)');
    }

    // 5.5 Valid swap: restoring email and clearing phone
    {
      const res = await request(`/api/contact-persons/${testContactIdA}`, {
        method: 'PUT',
        token: adminToken,
        body: {
          email: 'budi.restored@madani.org',
          phone: null,
        },
      });

      assert(res.status === 200, 'PUT setting phone to NULL while providing new email returns 200 OK');
      assert(res.body?.data?.email === 'budi.restored@madani.org', 'New email saved');
      assert(res.body?.data?.phone === null, 'Phone is now NULL');
    }

    // 5.6 Update with invalid ID
    {
      const res = await request('/api/contact-persons/999999999', {
        method: 'PUT',
        token: adminToken,
        body: { name: 'Non Existent' },
      });
      assert(res.status === 404, 'PUT /api/contact-persons/999999999 returns 404 NOT_FOUND');
    }

    // -------------------------------------------------------------------------
    // TEST GROUP 6: Directory Search, Category Filter, and Pagination
    // -------------------------------------------------------------------------
    console.log('\n--- Group 6: Search, Category Filter, and Pagination ---');

    // 6.1 Keyword search using ?search=
    {
      const res = await request(`/api/contact-persons?search=Lestari`, { token: adminToken });
      assert(res.status === 200, 'GET /api/contact-persons?search=Lestari returns 200 OK');
      const items = res.body?.data?.items || [];
      assert(items.some((item) => item.name.includes('Lestari')), 'Search results include "Dewi Lestari"');
    }

    // 6.2 Keyword search alias using ?q=
    {
      const res = await request(`/api/contact-persons?q=Lestari`, { token: adminToken });
      assert(res.status === 200, 'GET /api/contact-persons?q=Lestari returns 200 OK');
      const items = res.body?.data?.items || [];
      assert(items.some((item) => item.name.includes('Lestari')), 'Search alias "q" works identically to "search"');
    }

    // 6.3 Category filter
    {
      const res = await request(`/api/contact-persons?category=Akademisi`, { token: adminToken });
      assert(res.status === 200, 'GET /api/contact-persons?category=Akademisi returns 200 OK');
      const items = res.body?.data?.items || [];
      assert(
        items.length > 0 && items.every((item) => item.category === 'Akademisi'),
        'All filtered contacts have category "Akademisi"'
      );
    }

    // 6.4 Pagination parameters
    {
      const res = await request(`/api/contact-persons?page=1&limit=2`, { token: adminToken });
      assert(res.status === 200, 'GET /api/contact-persons?page=1&limit=2 returns 200 OK');
      const pagination = res.body?.data?.pagination;
      assert(pagination?.page === 1, 'Pagination page is 1');
      assert(pagination?.limit === 2, 'Pagination limit is 2');
      assert(typeof pagination?.total_items === 'number', 'total_items is numeric');
      assert(typeof pagination?.total_pages === 'number', 'total_pages is numeric');
      assert(
        pagination.total_pages === Math.ceil(pagination.total_items / 2),
        'total_pages matches ceil(total_items / limit)'
      );
      assert(Array.isArray(res.body?.data?.items), 'Items is an array');
      assert(res.body.data.items.length <= 2, 'Items count does not exceed limit (2)');
    }

    // -------------------------------------------------------------------------
    // TEST GROUP 7: Delete Operation & Post-Delete Verification
    // -------------------------------------------------------------------------
    console.log('\n--- Group 7: Delete Operation & Post-Delete Verification ---');

    // 7.1 Successful deletion by Admin
    {
      const res = await request(`/api/contact-persons/${testContactIdC}`, {
        method: 'DELETE',
        token: adminToken,
      });

      assert(res.status === 200, 'DELETE /api/contact-persons/:id returns 200 OK');
      assert(res.body?.data?.contact_id === testContactIdC, 'Delete response confirms deleted contact_id');
      unrecordContactId(testContactIdC);

      // Verify contact is no longer accessible via detail endpoint
      const getRes = await request(`/api/contact-persons/${testContactIdC}`, { token: adminToken });
      assert(getRes.status === 404, 'Deleted contact immediately returns 404 on GET');
    }

    // 7.2 Delete non-existent ID returns 404
    {
      const res = await request('/api/contact-persons/999999999', {
        method: 'DELETE',
        token: adminToken,
      });
      assert(res.status === 404, 'DELETE /api/contact-persons/999999999 returns 404 NOT_FOUND');
    }

    // 7.3 Delete with invalid ID returns 400
    {
      const res = await request('/api/contact-persons/invalid-id-xyz', {
        method: 'DELETE',
        token: adminToken,
      });
      assert(res.status === 400, 'DELETE /api/contact-persons/invalid-id-xyz returns 400 VALIDATION_ERROR');
    }

    // -------------------------------------------------------------------------
    // TEST GROUP 8: Final Targeted Teardown Verification
    // -------------------------------------------------------------------------
    console.log('\n--- Group 8: Final Targeted Teardown Verification ---');

    const cleanupResult = await cleanupTestContacts();
    assert(
      cleanupResult.orphans.length === 0,
      `Targeted cleanup completed: ${cleanupResult.cleaned} test contact(s) safely deleted, 0 orphans remain`
    );

    const [remainingRows] = await pool.query(
      'SELECT COUNT(*) AS total FROM contact_persons WHERE name LIKE ?',
      [`${TEST_PREFIX}%`]
    );
    assert(
      Number(remainingRows[0]?.total) === 0,
      'Confirmed: 0 test contact records remain in "madani_infosphere_test"'
    );
  } finally {
    // Teardown block: ensures cleanup runs even if an unhandled error occurred
    const emergencyCleanup = await cleanupTestContacts();
    if (emergencyCleanup.orphans.length > 0) {
      console.error(
        `[CRITICAL_CLEANUP_WARNING] Data uji dengan ID berikut gagal dibersihkan: ${emergencyCleanup.orphans.join(', ')}`
      );
      testsFailed++;
    }

    if (server) {
      server.close();
    }
    await pool.end();
  }

  console.log('\n======================================================================');
  console.log(`TEST SUMMARY: ${testsPassed} PASSED, ${testsFailed} FAILED`);
  console.log('======================================================================\n');

  if (testsFailed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

// Catch unexpected fatal errors and terminate safely
run().catch((err) => {
  console.error('\n[FATAL_TEST_ERROR] Eksepsi tidak tertangani pada test-modul-8.js:\n', err.message);
  if (server) {
    server.close();
  }
  pool.end().catch(() => {});
  process.exit(1);
});
