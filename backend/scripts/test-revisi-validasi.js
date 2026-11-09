'use strict';

/**
 * scripts/test-revisi-validasi.js
 * Dedicated integration test suite for Module 8 Contact Person Validation Revision.
 *
 * Requirements tested:
 * 1. Full valid creation (all fields filled): succeeds (201 Created).
 * 2. Empty required fields tested one by one:
 *    - name empty: rejected (400)
 *    - category empty: rejected (400)
 *    - email empty: rejected (400)
 *    - organization empty: rejected (400)
 *    - position empty: rejected (400)
 *    - classification empty: rejected (400)
 *    - country empty: rejected (400)
 * 3. Invalid email format: rejected (400).
 * 4. Invalid category: rejected (400).
 * 5. Invalid country ISO code: rejected (400).
 * 6. Phone number omitted / empty: allowed (201 Created with phone=null).
 * 7. Phone number with invalid format: rejected (400).
 * 8. Legacy contact edit with missing fields:
 *    - Contact inserted with NULL category/classification/country.
 *    - Update attempt without completing missing required fields: rejected (400).
 *    - Data in DB verified unchanged.
 *    - Update attempt with all required fields completed: succeeds (200 OK).
 * 9. RBAC guard: Staff cannot create, update, or delete contacts (403 Forbidden).
 */

process.env.NODE_ENV = 'test';

const http = require('http');
const app = require('../src/app');
const pool = require('../src/db/pool');
const { signAccessToken } = require('../src/utils/tokens');
const { ROLE_ID } = require('../src/constants/roles');
const { assertTestDatabaseIsolated } = require('../src/utils/testGuard');

let server;
let baseUrl;
let testsPassed = 0;
let testsFailed = 0;

const RUN_TIMESTAMP = Date.now();
const TEST_PREFIX = `[TEST-REVISI-VALIDASI-${RUN_TIMESTAMP}]`;
const createdContactIds = new Set();

function recordContactId(id) {
  if (id && Number.isInteger(Number(id))) {
    createdContactIds.add(Number(id));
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

async function cleanup() {
  const ids = Array.from(createdContactIds);
  if (ids.length === 0) return;

  await pool.query('DELETE FROM contact_persons WHERE contact_id IN (?)', [ids]);
  createdContactIds.clear();
}

async function run() {
  console.log('======================================================================');
  console.log('PENGUJIAN REVISI VALIDASI FIELD CONTACT PERSON — MODUL 8');
  console.log('======================================================================\n');

  // Isolation check
  const isolation = await assertTestDatabaseIsolated(pool);
  assert(true, `Isolasi database test terkonfirmasi ("${isolation.activeDb}")`);

  // Start test server
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });

  const adminToken = signAccessToken({ userId: 1, roleId: ROLE_ID.ADMIN });
  const staffToken = signAccessToken({ userId: 12, roleId: ROLE_ID.STAFF });

  const validTemplate = {
    name: `${TEST_PREFIX} Dr. Budi Santoso`,
    category: 'CSO',
    organization: 'Yayasan Madani Berkelanjutan',
    position: 'Direktur Eksekutif',
    classification: 'Mitra Strategis',
    email: 'budi.santoso@madani.org',
    country: 'ID',
    phone: '+6281234567890',
  };

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Seluruh field wajib terisi dengan data valid: berhasil
    // -------------------------------------------------------------------------
    console.log('\n--- Uji 1: Seluruh Field Wajib Terisi Valid ---');
    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: validTemplate,
      });

      assert(res.status === 201, 'POST dengan seluruh field valid menghasilkan 201 CREATED');
      assert(res.body?.data?.contact_id > 0, 'Response menyertakan contact_id baru');
      assert(res.body?.data?.name === validTemplate.name, 'Nama tersimpan sesuai payload');
      recordContactId(res.body?.data?.contact_id);
    }

    // -------------------------------------------------------------------------
    // TEST 2: Setiap field wajib dikosongkan satu per satu: ditolak (400)
    // -------------------------------------------------------------------------
    console.log('\n--- Uji 2: Setiap Field Wajib Dikosongkan Satu per Satu ---');
    const requiredFields = [
      { field: 'name', emptyVal: '' },
      { field: 'category', emptyVal: '' },
      { field: 'email', emptyVal: '' },
      { field: 'organization', emptyVal: '' },
      { field: 'position', emptyVal: '' },
      { field: 'classification', emptyVal: '' },
      { field: 'country', emptyVal: '' },
    ];

    for (const item of requiredFields) {
      const payload = { ...validTemplate, [item.field]: item.emptyVal };
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: payload,
      });

      assert(
        res.status === 400 && res.body?.error?.code === 'VALIDATION_ERROR',
        `Field "${item.field}" dikosongkan ditolak dengan 400 VALIDATION_ERROR`
      );
      assert(
        Array.isArray(res.body?.error?.details) &&
          res.body.error.details.some((d) => d.field === item.field),
        `Error details menyertakan field "${item.field}"`
      );
    }

    // -------------------------------------------------------------------------
    // TEST 3: Email tidak valid: ditolak (400)
    // -------------------------------------------------------------------------
    console.log('\n--- Uji 3: Format Email Tidak Valid ---');
    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: { ...validTemplate, email: 'bukan-email-valid' },
      });

      assert(res.status === 400, 'Format email tidak valid ditolak dengan 400 VALIDATION_ERROR');
      assert(
        res.body?.error?.details?.some((d) => d.field === 'email' && d.message.includes('Format email tidak valid')),
        'Pesan error spesifik: "Format email tidak valid."'
      );
    }

    // -------------------------------------------------------------------------
    // TEST 4: Kategori tidak valid: ditolak (400)
    // -------------------------------------------------------------------------
    console.log('\n--- Uji 4: Kategori Tidak Valid ---');
    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: { ...validTemplate, category: 'KategoriIlegal123' },
      });

      assert(res.status === 400, 'Kategori tidak terdaftar ditolak dengan 400 VALIDATION_ERROR');
      assert(
        res.body?.error?.details?.some((d) => d.field === 'category'),
        'Error detail menunjuk field category'
      );
    }

    // -------------------------------------------------------------------------
    // TEST 5: Kode negara tidak valid: ditolak (400)
    // -------------------------------------------------------------------------
    console.log('\n--- Uji 5: Kode Negara Tidak Valid ---');
    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: { ...validTemplate, country: 'ZZZ' },
      });

      assert(res.status === 400, 'Kode negara tidak terdaftar di ISO 3166-1 alpha-2 ditolak (400)');
      assert(
        res.body?.error?.details?.some((d) => d.field === 'country'),
        'Error detail menunjuk field country'
      );
    }

    // -------------------------------------------------------------------------
    // TEST 6: No. HP kosong: tetap diperbolehkan (201)
    // -------------------------------------------------------------------------
    console.log('\n--- Uji 6: No. HP Kosong (Opsional) ---');
    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: { ...validTemplate, name: `${TEST_PREFIX} Tanpa No HP`, phone: '' },
      });

      assert(res.status === 201, 'No. HP kosong (empty string) diterima dengan 201 CREATED');
      assert(res.body?.data?.phone === null, 'No. HP tersimpan sebagai NULL di database');
      recordContactId(res.body?.data?.contact_id);
    }

    {
      const payloadNoPhone = { ...validTemplate, name: `${TEST_PREFIX} Omit No HP` };
      delete payloadNoPhone.phone;

      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: payloadNoPhone,
      });

      assert(res.status === 201, 'No. HP di-omit dari payload diterima dengan 201 CREATED');
      assert(res.body?.data?.phone === null, 'No. HP omitted tersimpan sebagai NULL');
      recordContactId(res.body?.data?.contact_id);
    }

    // -------------------------------------------------------------------------
    // TEST 7: No. HP terisi dengan format tidak valid: ditolak (400)
    // -------------------------------------------------------------------------
    console.log('\n--- Uji 7: Format No. HP Tidak Valid ---');
    {
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: adminToken,
        body: { ...validTemplate, phone: '08123456789' }, // lacks leading +
      });

      assert(res.status === 400, 'No. HP tanpa tanda "+" E.164 ditolak dengan 400 VALIDATION_ERROR');
      assert(
        res.body?.error?.details?.some((d) => d.field === 'phone' && d.message.includes('format E.164')),
        'Pesan error spesifik format E.164'
      );
    }

    // -------------------------------------------------------------------------
    // TEST 8: Edit kontak lama yang memiliki field kosong: validasi meminta
    // field wajib dilengkapi tanpa mengubah data secara otomatis
    // -------------------------------------------------------------------------
    console.log('\n--- Uji 8: Edit Kontak Lama dengan Field Kosong ---');
    // Sisipkan record simulasi kontak lama langsung ke DB dengan kategori, klasifikasi, dan negara NULL
    const [insertResult] = await pool.query(
      `INSERT INTO contact_persons (user_id, name, organization, position, category, classification, email, country, phone)
       VALUES (?, ?, ?, ?, NULL, NULL, ?, NULL, ?)`,
      [
        1,
        `${TEST_PREFIX} Kontak Warisan Lama`,
        'Lembaga Tradisional',
        'Staff Lapangan',
        'lama@warisan.org',
        '+6281299998888',
      ]
    );
    const legacyContactId = insertResult.insertId;
    recordContactId(legacyContactId);

    // 8.1 Coba update sebagian (hanya nama) tanpa melengkapi field wajib yang NULL
    {
      const res = await request(`/api/contact-persons/${legacyContactId}`, {
        method: 'PUT',
        token: adminToken,
        body: {
          name: `${TEST_PREFIX} Kontak Warisan Baru`,
        },
      });

      assert(
        res.status === 400,
        'Update kontak lama tanpa melengkapi field wajib (kategori, klasifikasi, negara) ditolak (400)'
      );
      assert(
        res.body?.error?.message?.includes('Mohon lengkapi seluruh field wajib'),
        'Pesan error meminta pengguna melengkapi seluruh field wajib'
      );

      // Verifikasi di DB: data lama tidak berubah otomatis
      const [checkRows] = await pool.query(
        'SELECT name, category, classification, country FROM contact_persons WHERE contact_id = ?',
        [legacyContactId]
      );
      assert(
        checkRows[0]?.name === `${TEST_PREFIX} Kontak Warisan Lama`,
        'Integritas data lama terjaga: Nama di DB tetap tidak berubah'
      );
      assert(
        checkRows[0]?.category === null && checkRows[0]?.country === null,
        'Field NULL pada data lama tidak diubah atau dimutasi otomatis'
      );
    }

    // 8.2 Update kontak lama dengan melengkapi seluruh field wajib
    {
      const res = await request(`/api/contact-persons/${legacyContactId}`, {
        method: 'PUT',
        token: adminToken,
        body: {
          name: `${TEST_PREFIX} Kontak Warisan Diperbarui`,
          category: 'Akademisi',
          organization: 'Lembaga Tradisional',
          position: 'Staff Lapangan',
          classification: 'Mitra Riset',
          email: 'lama.diperbarui@warisan.org',
          country: 'ID',
        },
      });

      assert(
        res.status === 200,
        'Update kontak lama dengan melengkapi seluruh field wajib berhasil (200 OK)'
      );
      assert(
        res.body?.data?.category === 'Akademisi' && res.body?.data?.country === 'ID',
        'Data berhasil diperbarui setelah field wajib dilengkapi'
      );
    }

    // -------------------------------------------------------------------------
    // TEST 9: Staff memiliki izin Full CRUD Contact Person (Role Guard & Otorisasi Mandiri)
    // -------------------------------------------------------------------------
    console.log('\n--- Uji 9: Keamanan RBAC — Staff Memiliki Akses CRUD Contact Person ---');
    let staffContactId = null;
    {
      const staffPayload = {
        ...validTemplate,
        name: `${TEST_PREFIX} Kontak Buatan Staff`,
        email: 'staff.created@madani.org',
      };
      const res = await request('/api/contact-persons', {
        method: 'POST',
        token: staffToken,
        body: staffPayload,
      });
      assert(res.status === 201, 'Staff POST /api/contact-persons menghasilkan 201 CREATED');
      staffContactId = res.body?.data?.contact_id;
      if (staffContactId) {
        createdContactIds.push(staffContactId);
      }
    }

    if (staffContactId) {
      const resPut = await request(`/api/contact-persons/${staffContactId}`, {
        method: 'PUT',
        token: staffToken,
        body: { position: 'Staff Peneliti Senior' },
      });
      assert(resPut.status === 200, 'Staff PUT /api/contact-persons/:id menghasilkan 200 OK');

      const resDel = await request(`/api/contact-persons/${staffContactId}`, {
        method: 'DELETE',
        token: staffToken,
      });
      assert(resDel.status === 200, 'Staff DELETE /api/contact-persons/:id menghasilkan 200 OK');
    }

    // Negative guard: unauthenticated request rejected with 401
    {
      const resUnauth = await request('/api/contact-persons', {
        method: 'POST',
        body: validTemplate,
      });
      assert(resUnauth.status === 401, 'Unauthenticated POST /api/contact-persons menghasilkan 401 UNAUTHENTICATED');
    }
  } finally {
    await cleanup();
    if (server) server.close();
    await pool.end();
  }

  console.log('\n======================================================================');
  console.log(`HASIL AKHIR: ${testsPassed} PASSED, ${testsFailed} FAILED`);
  console.log('======================================================================\n');

  if (testsFailed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

run().catch((err) => {
  console.error('[FATAL_ERROR]', err);
  if (server) server.close();
  pool.end().catch(() => {});
  process.exit(1);
});
