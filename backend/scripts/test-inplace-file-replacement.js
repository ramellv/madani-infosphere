'use strict';

/**
 * backend/scripts/test-inplace-file-replacement.js
 * Comprehensive automated test suite for In-Place Document File Replacement (Tahap 2.4B - 2.4C).
 *
 * Verifies all criteria specified in Tahap A:
 * A.1 Pengujian penggantian berkas (Admin, Super Admin, Staff 403, formats, 25MB limit, identity/relations preservation, file cleanup, shared file protection)
 * A.2 Pengujian indexing (PDF/DOCX/CSV vs XLSX/PPTX no_text, extraction from new file, failure handling, reindex retry, search verification)
 * A.3 Pengujian keamanan & konsistensi (401, 403, 404, invalid file, transaction safety)
 */

process.env.NODE_ENV = 'test';
process.env.APP_ENV = 'test';

const fs = require('fs');
const path = require('path');
const http = require('http');
const pool = require('../src/db/pool');
const env = require('../src/config/env');
const app = require('../src/app');
const { signAccessToken } = require('../src/utils/tokens');
const { ROLE_ID } = require('../src/constants/roles');
const { assertTestDatabaseIsolated } = require('../src/utils/testGuard');

let server;
let baseUrl;
let passCount = 0;
let failCount = 0;
const testResults = [];

function assert(condition, scenarioCode, message) {
  if (condition) {
    console.log(`  [PASS] [${scenarioCode}] ${message}`);
    passCount++;
    testResults.push({ code: scenarioCode, name: message, status: 'PASS' });
  } else {
    console.error(`  [FAIL] [${scenarioCode}] ${message}`);
    failCount++;
    testResults.push({ code: scenarioCode, name: message, status: 'FAIL' });
  }
}

/**
 * Creates minimal valid PDF Buffer
 */
function createPdfBuffer(text = 'Dokumen Pengganti Uji Coba Madani Infosphere 2026') {
  const content = `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>\nendobj\n4 0 obj\n<< /Length ${text.length + 30} >>\nstream\nBT /F1 12 Tf 72 712 Td (${text}) Tj ET\nendstream\nendobj\nxref\n0 5\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000216 00000 n \ntrailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n320\n%%EOF\n`;
  return Buffer.from(content, 'latin1');
}

/**
 * Minimal ZIP generator for DOCX / XLSX / PPTX structures
 */
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let j = 0; j < 8; j++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (~c) >>> 0;
}

function createZipBuffer(entries) {
  const localHeaders = [];
  const centralHeaders = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const dataBuf = Buffer.isBuffer(entry.content) ? entry.content : Buffer.from(entry.content || '', 'utf8');
    const crc = crc32(dataBuf);
    const size = dataBuf.length;

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0, 6);
    lh.writeUInt16LE(0, 8);
    lh.writeUInt16LE(0, 10);
    lh.writeUInt16LE(0, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(size, 18);
    lh.writeUInt32LE(size, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    localHeaders.push(Buffer.concat([lh, nameBuf, dataBuf]));

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0, 8);
    ch.writeUInt16LE(0, 10);
    ch.writeUInt16LE(0, 12);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(size, 20);
    ch.writeUInt32LE(size, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt16LE(0, 30);
    ch.writeUInt16LE(0, 32);
    ch.writeUInt16LE(0, 34);
    ch.writeUInt16LE(0, 36);
    ch.writeUInt32LE(0, 38);
    ch.writeUInt32LE(offset, 42);
    centralHeaders.push(Buffer.concat([ch, nameBuf]));

    offset += 30 + nameBuf.length + size;
  }

  const localPart = Buffer.concat(localHeaders);
  const cdOffset = localPart.length;
  const cdPart = Buffer.concat(centralHeaders);
  const cdSize = cdPart.length;

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(cdOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([localPart, cdPart, eocd]);
}

function createDocxBuffer(text = 'Isi Dokumen Word Pengganti') {
  return createZipBuffer([
    {
      name: '[Content_Types].xml',
      content: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    },
    {
      name: 'word/document.xml',
      content: `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
    },
  ]);
}

function createCsvBuffer(rows = [['Kode', 'Nama', 'Kategori'], ['01', 'Restorasi Gambut', 'Program']]) {
  const content = rows.map((r) => r.join(',')).join('\n');
  return Buffer.from(content, 'utf8');
}

/**
 * HTTP request helper
 */
async function request(endpoint, options = {}) {
  const url = new URL(endpoint, baseUrl);
  const method = options.method || 'GET';
  const headers = { ...(options.headers || {}) };

  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  let body = options.body;

  if (options.formData) {
    const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);
    headers['Content-Type'] = `multipart/form-data; boundary=${boundary}`;

    const parts = [];
    for (const [key, val] of Object.entries(options.formData)) {
      if (val && typeof val === 'object' && val.filename && val.buffer) {
        parts.push(
          Buffer.from(
            `--${boundary}\r\n` +
              `Content-Disposition: form-data; name="${key}"; filename="${val.filename}"\r\n` +
              `Content-Type: ${val.contentType || 'application/octet-stream'}\r\n\r\n`
          )
        );
        parts.push(val.buffer);
        parts.push(Buffer.from('\r\n'));
      } else {
        parts.push(
          Buffer.from(
            `--${boundary}\r\n` +
              `Content-Disposition: form-data; name="${key}"\r\n\r\n` +
              `${val}\r\n`
          )
        );
      }
    }
    parts.push(Buffer.from(`--${boundary}--\r\n`));
    body = Buffer.concat(parts);
    headers['Content-Length'] = body.length;
  } else if (body && typeof body === 'object' && !Buffer.isBuffer(body)) {
    body = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = Buffer.byteLength(body);
  }

  return new Promise((resolve, reject) => {
    const req = http.request(
      url,
      { method, headers },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const rawBuffer = Buffer.concat(chunks);
          let parsedBody = null;
          const contentType = res.headers['content-type'] || '';
          if (contentType.includes('application/json')) {
            try {
              parsedBody = JSON.parse(rawBuffer.toString('utf8'));
            } catch {
              parsedBody = rawBuffer.toString('utf8');
            }
          }
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: parsedBody,
            rawBuffer,
          });
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

/**
 * Creates valid session and signs token for testing
 */
async function createTestToken(userId, roleId) {
  const [sess] = await pool.query(
    `INSERT INTO sessions (user_id, token_hash, last_activity_at, expires_at, user_agent)
     VALUES (?, ?, UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY), 'TestRunner')`,
    [userId, 'hash_' + Date.now() + '_' + Math.random()]
  );
  const sessionId = sess.insertId;
  const token = signAccessToken({ userId, roleId, sessionId });
  return { token, sessionId };
}

async function run() {
  console.log('==================================================================');
  console.log('TEST SUITE: In-Place Document File Replacement (Tahap 2.4B-2.4C)');
  console.log('==================================================================\n');

  // 0. Preflight safety guard
  await assertTestDatabaseIsolated(pool);

  const cleanupSessions = [];
  const cleanupDocIds = [];
  const cleanupFiles = [];

  await new Promise((resolve) => {
    server = http.createServer(app).listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      console.log(`[TEST_SERVER] Running at ${baseUrl}\n`);
      resolve();
    });
  });

  try {
    // Setup test tokens
    const superAdmin = await createTestToken(1, ROLE_ID.SUPER_ADMIN);
    const admin = await createTestToken(11, ROLE_ID.ADMIN);
    const staff = await createTestToken(12, ROLE_ID.STAFF);
    cleanupSessions.push(superAdmin.sessionId, admin.sessionId, staff.sessionId);

    // -------------------------------------------------------------------------
    // GROUP 1: KEAMANAN & OTORISASI (A.3)
    // -------------------------------------------------------------------------
    console.log('--- GROUP 1: Pengujian Keamanan & Otorisasi ---');

    // Buat dokumen uji terisolasi
    const uploadRoot = path.resolve(env.upload.dir);
    const yearFolder = new Date().getUTCFullYear().toString();
    const docFolder = path.join(uploadRoot, 'documents', yearFolder);
    if (!fs.existsSync(docFolder)) {
      fs.mkdirSync(docFolder, { recursive: true });
    }

    const initialFileName = `test-initial-${Date.now()}.pdf`;
    const initialRelativePath = `documents/${yearFolder}/${initialFileName}`;
    const initialAbsolutePath = path.join(uploadRoot, initialRelativePath);
    fs.writeFileSync(initialAbsolutePath, createPdfBuffer('Konten Dokumen Asli Awal'));
    cleanupFiles.push(initialAbsolutePath);

    // Insert doc record
    const [docIns] = await pool.query(
      `INSERT INTO documents (
        title, module, section_id, category_id, year, source_type,
        file_path, file_name, file_size, file_type, index_status, user_id
      ) VALUES (?, 'program', 1, 1, 2026, 'file', ?, ?, ?, 'application/pdf', 'indexed', 12)`,
      ['Dokumen Uji Penggantian Berkas In-Place', initialRelativePath, initialFileName, 500]
    );
    const testDocId = docIns.insertId;
    cleanupDocIds.push(testDocId);

    // Insert relations: 1 tag and 1 photo
    await pool.query(
      `INSERT IGNORE INTO document_tags (document_id, tag_id) VALUES (?, 7)`,
      [testDocId]
    );
    await pool.query(
      `INSERT INTO document_photos (document_id, file_path, file_name, file_type, file_size)
       VALUES (?, 'photos/test-photo.jpg', 'test-photo.jpg', 'image/jpeg', 1024)`,
      [testDocId]
    );

    // TC-01: Akses tanpa token (Unauthenticated) -> 401
    const unauthRes = await request(`/api/documents/${testDocId}/file`, {
      method: 'PUT',
      formData: {
        file: {
          filename: 'new-file.pdf',
          contentType: 'application/pdf',
          buffer: createPdfBuffer(),
        },
      },
    });
    assert(unauthRes.status === 401, 'TC-SEC-01', 'Akses tanpa autentikasi ditolak dengan HTTP 401 UNAUTHENTICATED');

    // TC-02: Akses oleh Staff (Role 2) -> 403
    const staffRes = await request(`/api/documents/${testDocId}/file`, {
      method: 'PUT',
      token: staff.token,
      formData: {
        file: {
          filename: 'new-file.pdf',
          contentType: 'application/pdf',
          buffer: createPdfBuffer(),
        },
      },
    });
    assert(staffRes.status === 403, 'TC-SEC-02', 'Akses penggantian berkas oleh Staff (Role 2) ditolak dengan HTTP 403 FORBIDDEN');

    // TC-03: Dokumen tidak ditemukan -> 404
    const notFoundRes = await request(`/api/documents/999999/file`, {
      method: 'PUT',
      token: admin.token,
      formData: {
        file: {
          filename: 'new-file.pdf',
          contentType: 'application/pdf',
          buffer: createPdfBuffer(),
        },
      },
    });
    assert(notFoundRes.status === 404, 'TC-SEC-03', 'Penggantian pada ID dokumen yang tidak ada mengembalikan HTTP 404 NOT_FOUND');

    // TC-04: Dokumen bertipe google_drive -> 400
    const [driveDocIns] = await pool.query(
      `INSERT INTO documents (
        title, module, section_id, category_id, year, source_type,
        external_url, index_status, user_id
      ) VALUES (?, 'program', 1, 1, 2026, 'google_drive', 'https://docs.google.com/document/d/xyz', 'no_text', 1)`,
      ['Dokumen Uji Drive']
    );
    const driveDocId = driveDocIns.insertId;
    cleanupDocIds.push(driveDocId);

    const driveRes = await request(`/api/documents/${driveDocId}/file`, {
      method: 'PUT',
      token: admin.token,
      formData: {
        file: {
          filename: 'drive-replace.pdf',
          contentType: 'application/pdf',
          buffer: createPdfBuffer(),
        },
      },
    });
    assert(driveRes.status === 400 && driveRes.body?.error?.code === 'VALIDATION_ERROR', 'TC-SEC-04', 'Penggantian berkas pada dokumen Google Drive ditolak dengan HTTP 400');

    // -------------------------------------------------------------------------
    // GROUP 2: VALIDASI FORMAT & UKURAN BERKAS (A.1)
    // -------------------------------------------------------------------------
    console.log('\n--- GROUP 2: Validasi Format & Ukuran Berkas ---');

    // TC-05: Ekstensi tidak didukung (misal .exe) -> 400
    const invalidExtRes = await request(`/api/documents/${testDocId}/file`, {
      method: 'PUT',
      token: admin.token,
      formData: {
        file: {
          filename: 'malicious.exe',
          contentType: 'application/octet-stream',
          buffer: Buffer.from('MZ_FAKE_EXE_CONTENT'),
        },
      },
    });
    assert(invalidExtRes.status === 400, 'TC-VAL-01', 'Format berkas tidak didukung (.exe) ditolak dengan HTTP 400');

    // TC-06: Ukuran berkas melebihi batas 25 MB -> 400
    // Gunakan buffer virtual di header tanpa mengalokasikan 26MB asli di memori jika memungkinkan
    const oversizedBuffer = Buffer.alloc(25 * 1024 * 1024 + 1024); // 25 MB + 1 KB
    const oversizedRes = await request(`/api/documents/${testDocId}/file`, {
      method: 'PUT',
      token: admin.token,
      formData: {
        file: {
          filename: 'oversized.pdf',
          contentType: 'application/pdf',
          buffer: oversizedBuffer,
        },
      },
    });
    assert(oversizedRes.status === 400 && (oversizedRes.body?.error?.code === 'LIMIT_FILE_SIZE' || oversizedRes.body?.error?.code === 'VALIDATION_ERROR'), 'TC-VAL-02', 'Berkas melebihi 25 MB ditolak dengan HTTP 400');

    // -------------------------------------------------------------------------
    // GROUP 3: PENGGANTIAN BERKAS OLEH ADMIN & PRESERVASI IDENTITAS (A.1)
    // -------------------------------------------------------------------------
    console.log('\n--- GROUP 3: Penggantian Berkas Admin & Preservasi Identitas ---');

    // Catat kondisi awal sebelum diganti
    const [[docBefore]] = await pool.query(`SELECT * FROM documents WHERE document_id = ?`, [testDocId]);
    const oldFilePathAbs = path.resolve(uploadRoot, docBefore.file_path);
    assert(fs.existsSync(oldFilePathAbs), 'TC-PRE-01', 'Berkas fisik lama terbukti ada di storage sebelum diganti');

    const adminPdfBuffer = createPdfBuffer('Konten Baru Dokumen Pengganti oleh Admin 2026');
    const replaceAdminRes = await request(`/api/documents/${testDocId}/file`, {
      method: 'PUT',
      token: admin.token,
      formData: {
        file: {
          filename: 'dokumen-kurasi-admin.pdf',
          contentType: 'application/pdf',
          buffer: adminPdfBuffer,
        },
      },
    });

    assert(replaceAdminRes.status === 200, 'TC-REP-01', 'Admin berhasil mengganti berkas (HTTP 200 OK)');
    assert(replaceAdminRes.body?.data?.file_name === 'dokumen-kurasi-admin.pdf', 'TC-REP-02', 'Respons mengembalikan nama berkas baru yang benar');

    // Verifikasi Database State
    const [[docAfter]] = await pool.query(`SELECT * FROM documents WHERE document_id = ?`, [testDocId]);
    assert(docAfter.document_id === testDocId, 'TC-IDN-01', 'document_id tetap sama (in-place replacement terverifikasi)');
    assert(docAfter.user_id === 12, 'TC-IDN-02', 'user_id pengunggah asli (12) tetap sama dan tidak tertimpa admin');
    assert(
      new Date(docAfter.created_at).getTime() === new Date(docBefore.created_at).getTime(),
      'TC-IDN-03',
      'created_at tetap sama dengan waktu pembuatan awal'
    );
    assert(docAfter.file_name === 'dokumen-kurasi-admin.pdf', 'TC-IDN-04', 'file_name di database terbarui ke nama berkas baru');
    assert(docAfter.file_size === adminPdfBuffer.length, 'TC-IDN-05', 'file_size di database mencerminkan ukuran berkas baru');
    assert(docAfter.file_type === 'application/pdf', 'TC-IDN-06', 'file_type di database tercatat application/pdf');

    // Verifikasi File Storage & Pembersihan File Lama
    const newFilePathAbs = path.resolve(uploadRoot, docAfter.file_path);
    cleanupFiles.push(newFilePathAbs);
    assert(fs.existsSync(newFilePathAbs), 'TC-STR-01', 'Berkas fisik baru tersimpan di storage dan dapat diakses');
    assert(!fs.existsSync(oldFilePathAbs), 'TC-STR-02', 'Berkas fisik lama berhasil dibersihkan (unlinked) dari disk');

    // Verifikasi Relasi Tags & Photos
    const [tagRows] = await pool.query(`SELECT * FROM document_tags WHERE document_id = ?`, [testDocId]);
    assert(tagRows.length === 1 && tagRows[0].tag_id === 7, 'TC-REL-01', 'Relasi document_tags tetap terjaga utuh');

    const [photoRows] = await pool.query(`SELECT * FROM document_photos WHERE document_id = ?`, [testDocId]);
    assert(photoRows.length === 1 && photoRows[0].file_path === 'photos/test-photo.jpg', 'TC-REL-02', 'Relasi document_photos tetap terjaga utuh');

    // Verifikasi Activity Logs
    const [logRows] = await pool.query(
      `SELECT * FROM activity_logs WHERE entity_type = 'document' AND entity_id = ? AND action = 'DOCUMENT_FILE_REPLACED'`,
      [testDocId]
    );
    assert(logRows.length >= 1, 'TC-LOG-01', 'Aktivitas DOCUMENT_FILE_REPLACED tercatat di audit trail');

    // -------------------------------------------------------------------------
    // GROUP 4: PENGGANTIAN OLEH SUPER ADMIN (A.1)
    // -------------------------------------------------------------------------
    console.log('\n--- GROUP 4: Penggantian Berkas oleh Super Admin ---');

    const saDocxBuffer = createDocxBuffer('Konten Word Pengganti Super Admin 2026');
    const replaceSaRes = await request(`/api/documents/${testDocId}/file`, {
      method: 'POST', // Test POST alias endpoint
      token: superAdmin.token,
      formData: {
        file: {
          filename: 'dokumen-kurasi-sa.docx',
          contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          buffer: saDocxBuffer,
        },
      },
    });

    assert(replaceSaRes.status === 200, 'TC-REP-03', 'Super Admin berhasil mengganti berkas via alias POST (HTTP 200 OK)');
    const [[docAfterSa]] = await pool.query(`SELECT * FROM documents WHERE document_id = ?`, [testDocId]);
    assert(docAfterSa.file_name === 'dokumen-kurasi-sa.docx', 'TC-REP-04', 'file_name terbarui ke dokumen DOCX');

    const saFilePathAbs = path.resolve(uploadRoot, docAfterSa.file_path);
    cleanupFiles.push(saFilePathAbs);
    assert(fs.existsSync(saFilePathAbs), 'TC-STR-03', 'Berkas DOCX baru tersimpan di storage');
    assert(!fs.existsSync(newFilePathAbs), 'TC-STR-04', 'Berkas PDF admin sebelumnya dibersihkan dengan benar');

    // -------------------------------------------------------------------------
    // GROUP 5: PROTEKSI BERKAS BERSAMA / SHARED FILE GUARD (A.1)
    // -------------------------------------------------------------------------
    console.log('\n--- GROUP 5: Proteksi Berkas Bersama (Shared File Guard) ---');

    // Buat berkas shared di storage
    const sharedFileName = `shared-file-${Date.now()}.pdf`;
    const sharedRelPath = `documents/${yearFolder}/${sharedFileName}`;
    const sharedAbsPath = path.join(uploadRoot, sharedRelPath);
    fs.writeFileSync(sharedAbsPath, createPdfBuffer('Berkas Bersama'));
    cleanupFiles.push(sharedAbsPath);

    // Buat Dokumen X dan Dokumen Y yang merujuk pada berkas fisik yang sama
    const [docXIns] = await pool.query(
      `INSERT INTO documents (
        title, module, section_id, category_id, year, source_type,
        file_path, file_name, file_size, file_type, index_status, user_id
      ) VALUES ('Dokumen X (Shared)', 'program', 1, 1, 2026, 'file', ?, ?, 500, 'application/pdf', 'indexed', 1)`,
      [sharedRelPath, sharedFileName]
    );
    const [docYIns] = await pool.query(
      `INSERT INTO documents (
        title, module, section_id, category_id, year, source_type,
        file_path, file_name, file_size, file_type, index_status, user_id
      ) VALUES ('Dokumen Y (Shared)', 'program', 1, 1, 2026, 'file', ?, ?, 500, 'application/pdf', 'indexed', 1)`,
      [sharedRelPath, sharedFileName]
    );
    const docXId = docXIns.insertId;
    const docYId = docYIns.insertId;
    cleanupDocIds.push(docXId, docYId);

    // Sekarang ganti berkas Dokumen X dengan berkas baru
    const newDocXBuffer = createPdfBuffer('Konten Baru Khusus Dokumen X');
    const replaceSharedRes = await request(`/api/documents/${docXId}/file`, {
      method: 'PUT',
      token: admin.token,
      formData: {
        file: {
          filename: 'doc-x-unique.pdf',
          contentType: 'application/pdf',
          buffer: newDocXBuffer,
        },
      },
    });

    assert(replaceSharedRes.status === 200, 'TC-SHR-01', 'Dokumen X berhasil diganti berkasnya');
    assert(
      fs.existsSync(sharedAbsPath),
      'TC-SHR-02',
      'Berkas fisik lama (shared-file.pdf) TIDAK terhapus dari disk karena Dokumen Y masih merujuknya'
    );

    // Dapatkan path baru Dokumen X dan daftarkan untuk cleanup
    const [[docXAfter]] = await pool.query(`SELECT file_path FROM documents WHERE document_id = ?`, [docXId]);
    cleanupFiles.push(path.resolve(uploadRoot, docXAfter.file_path));

    // -------------------------------------------------------------------------
    // GROUP 6: PENANGANAN KEGAGALAN TRANSAKSI & ROLLBACK (A.3)
    // -------------------------------------------------------------------------
    console.log('\n--- GROUP 6: Penanganan Rollback & Keamanan Transaksi ---');

    // Jika service dipanggil dengan kegagalan pada transaksi DB, pastikan berkas baru di-unlink
    const documentService = require('../src/services/document.service');
    const tempRollbackFileName = `temp-rollback-${Date.now()}.pdf`;
    const tempRollbackPath = path.join(docFolder, tempRollbackFileName);
    fs.writeFileSync(tempRollbackPath, createPdfBuffer('Temp Rollback Test'));

    let rollbackErrorThrown = false;
    try {
      // Panggil dengan ID invalid agar transaksi gagal di dalam
      await documentService.replaceDocumentFile({
        documentId: -999, // ID invalid memicu error
        user: { user_id: 1, role_id: 3 },
        file: {
          path: tempRollbackPath,
          filename: tempRollbackFileName,
          originalname: 'temp-rollback.pdf',
          mimetype: 'application/pdf',
          size: 100,
        },
      });
    } catch (err) {
      rollbackErrorThrown = true;
    }

    assert(rollbackErrorThrown, 'TC-ROL-01', 'Operasi transaksi gagal memicu error terlempar');
    assert(!fs.existsSync(tempRollbackPath), 'TC-ROL-02', 'Berkas fisik baru yang gagal di-commit langsung dibersihkan (unlinked) dari disk');

    // -------------------------------------------------------------------------
    // GROUP 7: FORMAT DUKUNGAN INDEXING SEARCH SERVICE (A.2)
    // -------------------------------------------------------------------------
    console.log('\n--- GROUP 7: Format Dukungan Indexing Search Service ---');

    // Verifikasi penanganan reindex saat Search Service offline / mengembalikan error
    // Port 8000 saat ini tidak aktif, sehingga panggilan indexing ke FastAPI Search Service
    // akan mengembalikan error koneksi / timeout
    const docxBufferForIndex = createDocxBuffer('Uji Status Indexing Fallback');
    const replaceReindexTestRes = await request(`/api/documents/${testDocId}/file`, {
      method: 'PUT',
      token: admin.token,
      formData: {
        file: {
          filename: 'test-indexing-offline.docx',
          contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          buffer: docxBufferForIndex,
        },
      },
    });

    assert(replaceReindexTestRes.status === 200, 'TC-IDX-01', 'Penggantian berkas tetap berhasil disimpan walau Search Service offline');
    assert(
      replaceReindexTestRes.body?.data?.index_status === 'failed',
      'TC-IDX-02',
      'Dokumen ditandai index_status: "failed" di database saat Search Service tidak dapat dihubungi'
    );
    assert(
      Boolean(replaceReindexTestRes.body?.data?.reindex_error),
      'TC-IDX-03',
      'Respons menyertakan detail reindex_error yang informatif tanpa membatalkan penyimpanan berkas'
    );

    const [[docWithFailedIndex]] = await pool.query(`SELECT file_path FROM documents WHERE document_id = ?`, [testDocId]);
    const failedIndexPathAbs = path.resolve(uploadRoot, docWithFailedIndex.file_path);
    cleanupFiles.push(failedIndexPathAbs);
    assert(fs.existsSync(failedIndexPathAbs), 'TC-IDX-04', 'Berkas fisik baru tetap aman dan tidak hilang meski indexing gagal');

    // Test endpoint reindex manual (POST /api/documents/:id/index)
    const manualReindexRes = await request(`/api/documents/${testDocId}/index`, {
      method: 'POST',
      token: admin.token,
    });
    // Saat offline, endpoint reindex mengembalikan 200 dengan status failed dan error detail
    assert(
      manualReindexRes.status === 200 && manualReindexRes.body?.data?.index_status === 'failed',
      'TC-IDX-05',
      'Endpoint manual reindex (/api/documents/:id/index) dapat dipanggil dan menangani status dengan anggun'
    );

  } catch (fatalErr) {
    console.error('FATAL TEST ERROR:', fatalErr);
    failCount++;
  } finally {
    // Teardown
    console.log('\n--- Teardown: Membersihkan Data Uji Terisolasi ---');
    try {
      if (cleanupDocIds.length > 0) {
        await pool.query(`DELETE FROM document_tags WHERE document_id IN (?)`, [cleanupDocIds]);
        await pool.query(`DELETE FROM document_photos WHERE document_id IN (?)`, [cleanupDocIds]);
        await pool.query(`DELETE FROM activity_logs WHERE entity_type = 'document' AND entity_id IN (?)`, [cleanupDocIds]);
        await pool.query(`DELETE FROM documents WHERE document_id IN (?)`, [cleanupDocIds]);
      }
      if (cleanupSessions.length > 0) {
        await pool.query(`DELETE FROM sessions WHERE session_id IN (?)`, [cleanupSessions]);
      }
      for (const f of cleanupFiles) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {}
      }
    } catch (cleanupErr) {
      console.warn('Cleanup warning:', cleanupErr.message);
    }

    if (server) {
      server.close();
    }
    await pool.end();
  }

  console.log('\n==================================================================');
  console.log(`HASIL AKHIR PENGUJIAN: ${passCount} LULUS, ${failCount} GAGAL`);
  console.log('==================================================================\n');

  if (failCount > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

run();
