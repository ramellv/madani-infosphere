'use strict';

/**
 * scripts/test-modul-10.js
 * Automated integration test suite for Module 10 — Slice 2: Express Backend Suggest Description.
 *
 * Scenarios covered:
 *   1. Safety Preflight & Test Database Isolation (assertTestDatabaseIsolated)
 *   2. Unauthenticated request rejected with HTTP 401 (UNAUTHENTICATED)
 *   3. Missing file payload rejected with HTTP 400 (VALIDATION_ERROR)
 *   4. Empty file (0 bytes) rejected with HTTP 400 (VALIDATION_ERROR)
 *   5. Unsupported extension (.exe, .xlsx) rejected with HTTP 400 (VALIDATION_ERROR)
 *   6. MIME type mismatch / spoofed magic bytes rejected with HTTP 400 (VALIDATION_ERROR)
 *   7. Valid document generates extractive description suggestion (status: 'success')
 *   8. Document without text layer handled safely (FastAPI status: 'no_text')
 *   9. Corrupted file handled safely (FastAPI status: 'failed')
 *  10. Search service unavailable / timeout returns graceful HTTP 503 (SERVICE_UNAVAILABLE)
 *  11. Oversized file (> 25 MB) rejected with HTTP 400 (LIMIT_FILE_SIZE)
 *  12. Zero database mutation verification (documents table unmodified)
 *  13. Zero disk leakage verification (no orphan files created in uploads directory)
 *  14. Normal document upload pipeline preserved without regression
 *
 * SAFETY RULES ENFORCED:
 * - process.env.NODE_ENV is forced to 'test' before any module loading.
 * - assertTestDatabaseIsolated(pool) verifies active database is strictly 'madani_infosphere_test'.
 * - Absolutely NO mutation is executed against development database 'madani_infosphere'.
 * - Passwords, secrets, and credentials are never printed or logged.
 */

process.env.NODE_ENV = 'test';

const http = require('http');
const fs = require('fs');
const path = require('path');
const app = require('../src/app');
const pool = require('../src/db/pool');
const env = require('../src/config/env');
const { signAccessToken } = require('../src/utils/tokens');
const { ROLE_ID } = require('../src/constants/roles');
const { assertTestDatabaseIsolated, REQUIRED_TEST_DB } = require('../src/utils/testGuard');

let server;
let baseUrl;
let testsPassed = 0;
let testsFailed = 0;

const RUN_TIMESTAMP = Date.now();
const TEST_TAG = `MOD10_${RUN_TIMESTAMP}`;

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    testsPassed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    testsFailed++;
  }
}

async function sendMultipartRequest(endpointPath, { token, fileBuffer, fileName, mimeType, omitFile = false, customFormData } = {}) {
  const url = `${baseUrl}${endpointPath}`;
  const headers = {};

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let body;
  if (customFormData) {
    body = customFormData;
  } else if (!omitFile) {
    const formData = new FormData();
    if (fileBuffer !== undefined) {
      const blob = new Blob([fileBuffer], { type: mimeType || 'application/octet-stream' });
      formData.append('file', blob, fileName || 'test.pdf');
    }
    body = formData;
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body,
  });

  const contentType = res.headers.get('content-type') || '';
  let resBody;
  if (contentType.includes('application/json')) {
    resBody = await res.json();
  } else {
    resBody = await res.text();
  }

  return {
    status: res.status,
    headers: res.headers,
    body: resBody,
  };
}

// Minimal valid PDF with substantive text for extractive summarization
const VALID_TEXT_PDF = Buffer.from(
  '%PDF-1.4\n' +
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n' +
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n' +
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n' +
    '4 0 obj\n<< /Length 212 >>\nstream\n' +
    'BT /F1 12 Tf 72 712 Td (Laporan Program Restorasi Lahan Gambut Berkelanjutan di Kalimantan Tahun 2026. Kegiatan ini bertujuan memperkuat tata kelola hutan adat dan penurunan emisi deforestasi nasional secara terukur.) Tj ET\n' +
    'endstream\nendobj\n' +
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n' +
    'xref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000244 00000 n \n0000000510 00000 n \n' +
    'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n581\n%%EOF\n'
);

// Valid PDF structure but with 0 text content (blank page, simulates scanned image PDF)
const NO_TEXT_PDF = Buffer.from(
  '%PDF-1.4\n' +
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n' +
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n' +
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\nendobj\n' +
    'xref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n185\n%%EOF\n'
);

// Valid CSV buffer with narrative text
const VALID_CSV = Buffer.from(
  'judul,ringkasan,kegiatan\n' +
    'Program Gambut,Restorasi gambut berkelanjutan di wilayah Kalimantan Tengah untuk mencegah kebakaran hutan tahun 2026,Pemberdayaan masyarakat adat\n' +
    'Advokasi Tata Kelola,Transparansi perizinan konsesi perkebunan sawit dalam kerangka kebijakan satu peta,Kajian yuridis kebijakan lingkungan\n'
);

// PDF with permitted scanner prefix header (< 1024 bytes before %PDF-)
const VALID_PDF_WITH_PREFIX = Buffer.concat([
  Buffer.from('% Scanner Comment Prefix\r\n% Generator: Madani-Test-Exporter\r\n'),
  VALID_TEXT_PDF,
]);

// Valid DOCX buffer loaded from existing sample fixture
const SAMPLE_DOCX_PATH = path.join(__dirname, '../uploads/documents/2026/c9243e83-6304-4812-8ebd-34b55c6978a9.docx');
const VALID_DOCX = fs.existsSync(SAMPLE_DOCX_PATH)
  ? fs.readFileSync(SAMPLE_DOCX_PATH)
  : Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]),
      Buffer.from('[Content_Types].xml\x00\x00word/document.xml\x00\x00'),
    ]);

// Arbitrary ZIP archive disguised as .docx (must be rejected due to lack of OpenXML markers)
const FAKE_DOCX_ARBITRARY_ZIP = Buffer.concat([
  Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x0a, 0x00, 0x00, 0x00]),
  Buffer.from('archive/sample.txt\x00\x00arbitrary binary content'),
]);

// Valid CSV with UTF-8 BOM
const VALID_CSV_UTF8_BOM = Buffer.concat([
  Buffer.from([0xef, 0xbb, 0xbf]),
  VALID_CSV,
]);

// CSV with UTF-16 LE BOM (unsupported encoding, must be rejected safely)
const CSV_UTF16_LE = Buffer.concat([
  Buffer.from([0xff, 0xfe]),
  Buffer.from('judul,ringkasan\nProgram,Konservasi Gambut Berkelanjutan\n', 'utf16le'),
]);

// Binary file disguised as CSV (must be rejected)
const BINARY_DISGUISED_CSV = Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xff\xff', 'latin1');

function countFilesInDir(dirPath) {
  if (!fs.existsSync(dirPath)) return 0;
  let count = 0;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      count += countFilesInDir(fullPath);
    } else if (entry.isFile()) {
      count++;
    }
  }
  return count;
}

async function runTests() {
  console.log('======================================================================');
  console.log(` AUTOMATED TEST SUITE: MODULE 10 SLICE 2 SUGGEST DESCRIPTION`);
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

    // Initial database document count snapshot
    const [initialRows] = await pool.query('SELECT COUNT(*) AS total FROM documents');
    const initialDocCount = initialRows[0].total;

    // Initial filesystem count snapshot
    const initialUploadCount = countFilesInDir(isolation.uploadDir);

    // ------------------------------------------------------------------
    // SCENARIO 2: Server Setup & Auth Tokens
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 2] Server Initialization & Token Preparation...');
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;
    baseUrl = `http://127.0.0.1:${port}`;
    console.log(`  Test HTTP server running at ${baseUrl}`);

    const staffToken = signAccessToken({
      userId: 12,
      roleId: ROLE_ID.STAFF,
    });

    const adminToken = signAccessToken({
      userId: 1,
      roleId: ROLE_ID.ADMIN,
    });

    assert(Boolean(staffToken && adminToken), 'Staff and Admin JWT tokens successfully generated.');

    // ------------------------------------------------------------------
    // SCENARIO 3: Test 1 — Unauthenticated Request Rejected (401)
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 3] Test 1: Unauthenticated request rejected with HTTP 401...');
    const unauthRes = await sendMultipartRequest('/api/documents/suggest-description', {
      fileBuffer: VALID_TEXT_PDF,
      fileName: 'doc.pdf',
      mimeType: 'application/pdf',
    });
    assert(unauthRes.status === 401, `Status code is 401 (got ${unauthRes.status})`);
    assert(
      unauthRes.body?.error?.code === 'UNAUTHENTICATED',
      `Error code is 'UNAUTHENTICATED' (got ${unauthRes.body?.error?.code})`
    );

    // ------------------------------------------------------------------
    // SCENARIO 4: Test 2 — Missing File Payload Rejected (400)
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 4] Test 2: Request without file rejected with HTTP 400...');
    const noFileRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      omitFile: true,
    });
    assert(noFileRes.status === 400, `Status code is 400 (got ${noFileRes.status})`);
    assert(
      noFileRes.body?.error?.code === 'VALIDATION_ERROR',
      `Error code is 'VALIDATION_ERROR' (got ${noFileRes.body?.error?.code})`
    );

    // ------------------------------------------------------------------
    // SCENARIO 5: Test 3 — Empty File (0 Bytes) Rejected (400)
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 5] Test 3: Empty 0-byte file rejected with HTTP 400...');
    const emptyFileRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: Buffer.alloc(0),
      fileName: 'empty.pdf',
      mimeType: 'application/pdf',
    });
    assert(emptyFileRes.status === 400, `Status code is 400 (got ${emptyFileRes.status})`);
    assert(
      emptyFileRes.body?.error?.code === 'VALIDATION_ERROR',
      `Error code is 'VALIDATION_ERROR' (got ${emptyFileRes.body?.error?.code})`
    );

    // ------------------------------------------------------------------
    // SCENARIO 6: Test 4 — Unsupported Extension Rejected (400)
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 6] Test 4: Unsupported extension (.exe, .xlsx) rejected with HTTP 400...');
    const exeRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: Buffer.from('MZ binary executable mock data'),
      fileName: 'program.exe',
      mimeType: 'application/octet-stream',
    });
    assert(exeRes.status === 400, `Status code for .exe is 400 (got ${exeRes.status})`);
    assert(
      exeRes.body?.error?.code === 'VALIDATION_ERROR',
      `Error code is 'VALIDATION_ERROR' (got ${exeRes.body?.error?.code})`
    );

    const xlsxRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]),
      fileName: 'spreadsheet.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    assert(xlsxRes.status === 400, `Status code for .xlsx is 400 (got ${xlsxRes.status})`);

    // ------------------------------------------------------------------
    // SCENARIO 7: Test 5 — MIME Type Mismatch & File Spoofing Rejected (400)
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 7] Test 5: MIME type mismatch & spoofed file signatures rejected...');
    // 7a: Wrong MIME type for PDF (e.g. image/png)
    const mimeMismatchRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: VALID_TEXT_PDF,
      fileName: 'document.pdf',
      mimeType: 'image/png',
    });
    assert(mimeMismatchRes.status === 400, `Status code for wrong MIME is 400 (got ${mimeMismatchRes.status})`);
    assert(
      mimeMismatchRes.body?.error?.code === 'VALIDATION_ERROR',
      `Error code is 'VALIDATION_ERROR' for MIME mismatch`
    );

    // 7b: Wrong MIME type for DOCX (e.g. application/x-msdownload)
    const docxMismatchRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: VALID_DOCX,
      fileName: 'document.docx',
      mimeType: 'application/x-msdownload',
    });
    assert(docxMismatchRes.status === 400, `Status code for DOCX MIME mismatch is 400 (got ${docxMismatchRes.status})`);

    // 7c: Spoofed PDF magic bytes (plain text pretending to be PDF)
    const spoofedRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: Buffer.from('This is plain text claiming to be a PDF without magic bytes'),
      fileName: 'spoofed.pdf',
      mimeType: 'application/pdf',
    });
    assert(spoofedRes.status === 400, `Status code for spoofed PDF magic bytes is 400 (got ${spoofedRes.status})`);
    assert(
      spoofedRes.body?.error?.code === 'VALIDATION_ERROR',
      `Error code is 'VALIDATION_ERROR' for spoofed PDF file signature`
    );

    // 7d: Arbitrary ZIP archive claiming to be DOCX (lacks OpenXML markers)
    const fakeDocxRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: FAKE_DOCX_ARBITRARY_ZIP,
      fileName: 'arbitrary_zip.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    assert(fakeDocxRes.status === 400, `Status code for arbitrary ZIP as DOCX is 400 (got ${fakeDocxRes.status})`);
    assert(
      fakeDocxRes.body?.error?.message?.includes('struktur berkas tidak valid') ||
        fakeDocxRes.body?.error?.code === 'VALIDATION_ERROR',
      `Arbitrary ZIP without OpenXML markers rejected`
    );

    // 7e: UTF-16 encoded CSV (unsupported encoding, rejected safely)
    const utf16CsvRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: CSV_UTF16_LE,
      fileName: 'data_utf16.csv',
      mimeType: 'text/csv',
    });
    assert(utf16CsvRes.status === 400, `Status code for UTF-16 CSV is 400 (got ${utf16CsvRes.status})`);
    assert(
      utf16CsvRes.body?.error?.message?.includes('UTF-16') ||
        utf16CsvRes.body?.error?.code === 'VALIDATION_ERROR',
      `UTF-16 CSV rejected with informative message: "${utf16CsvRes.body?.error?.message}"`
    );

    // 7f: Binary file disguised as CSV (contains null bytes)
    const binaryCsvRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: BINARY_DISGUISED_CSV,
      fileName: 'malicious.csv',
      mimeType: 'text/csv',
    });
    assert(binaryCsvRes.status === 400, `Status code for binary file as CSV is 400 (got ${binaryCsvRes.status})`);

    // ------------------------------------------------------------------
    // SCENARIO 8: Test 6 — Valid Formats & Browser MIME Variations (200)
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 8] Test 6: Valid formats & browser MIME variations (HTTP 200)...');
    // 8a: PDF with official MIME (application/pdf)
    const validPdfRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: VALID_TEXT_PDF,
      fileName: 'gambut_2026.pdf',
      mimeType: 'application/pdf',
    });
    assert(validPdfRes.status === 200, `Status code is 200 for official PDF MIME (got ${validPdfRes.status})`);
    assert(validPdfRes.body?.data?.status === 'success', `PDF data.status is 'success'`);

    // 8b: PDF with fallback MIME (application/octet-stream)
    const octetPdfRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: VALID_TEXT_PDF,
      fileName: 'report.pdf',
      mimeType: 'application/octet-stream',
    });
    assert(octetPdfRes.status === 200, `Status code is 200 for PDF application/octet-stream (got ${octetPdfRes.status})`);
    assert(octetPdfRes.body?.data?.status === 'success', `Octet-stream PDF accepted and summarized`);

    // 8c: PDF with permitted scanner prefix header (< 1024 bytes)
    const prefixPdfRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: VALID_PDF_WITH_PREFIX,
      fileName: 'scanned_prefix.pdf',
      mimeType: 'application/pdf',
    });
    assert(prefixPdfRes.status === 200, `Status code is 200 for PDF with prefix header (got ${prefixPdfRes.status})`);
    assert(prefixPdfRes.body?.data?.status === 'success', `PDF with prefix header accepted and summarized`);

    // 8d: DOCX with official MIME
    const docxOfficialRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: VALID_DOCX,
      fileName: 'sop.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    assert(docxOfficialRes.status === 200, `Status code is 200 for official DOCX MIME (got ${docxOfficialRes.status})`);
    assert(docxOfficialRes.body?.data?.status === 'success', `Official DOCX accepted and summarized`);

    // 8e: DOCX with ZIP MIME (application/zip - Windows/Edge browser variation)
    const docxZipRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: VALID_DOCX,
      fileName: 'sop_zip.docx',
      mimeType: 'application/zip',
    });
    assert(docxZipRes.status === 200, `Status code is 200 for DOCX with application/zip (got ${docxZipRes.status})`);
    assert(docxZipRes.body?.data?.status === 'success', `DOCX with application/zip accepted and summarized`);

    // 8f: DOCX with fallback MIME (application/octet-stream)
    const docxOctetRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: VALID_DOCX,
      fileName: 'sop_octet.docx',
      mimeType: 'application/octet-stream',
    });
    assert(docxOctetRes.status === 200, `Status code is 200 for DOCX with application/octet-stream (got ${docxOctetRes.status})`);
    assert(docxOctetRes.body?.data?.status === 'success', `DOCX with application/octet-stream accepted and summarized`);

    // 8g: CSV with official MIME (text/csv)
    const validCsvRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: VALID_CSV,
      fileName: 'inisiatif.csv',
      mimeType: 'text/csv',
    });
    assert(validCsvRes.status === 200, `Status code for valid CSV is 200 (got ${validCsvRes.status})`);
    assert(validCsvRes.body?.data?.status === 'success', `CSV data.status is 'success'`);

    // 8h: CSV with fallback MIME (text/plain & application/octet-stream)
    const csvOctetRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: VALID_CSV,
      fileName: 'data_octet.csv',
      mimeType: 'application/octet-stream',
    });
    assert(csvOctetRes.status === 200, `Status code is 200 for CSV application/octet-stream (got ${csvOctetRes.status})`);
    assert(csvOctetRes.body?.data?.status === 'success', `CSV with application/octet-stream accepted and summarized`);

    // 8i: CSV with UTF-8 BOM
    const csvBomRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: VALID_CSV_UTF8_BOM,
      fileName: 'data_utf8_bom.csv',
      mimeType: 'text/csv',
    });
    assert(csvBomRes.status === 200, `Status code is 200 for CSV with UTF-8 BOM (got ${csvBomRes.status})`);
    assert(csvBomRes.body?.data?.status === 'success', `CSV with UTF-8 BOM accepted and summarized`);

    // ------------------------------------------------------------------
    // SCENARIO 9: Test 7 — Document Without Text Layer Handled (no_text)
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 9] Test 7: Document without text layer handled safely (status: no_text)...');
    const noTextRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: NO_TEXT_PDF,
      fileName: 'scanned_doc.pdf',
      mimeType: 'application/pdf',
    });
    assert(noTextRes.status === 200, `Status code is 200 (got ${noTextRes.status})`);
    assert(noTextRes.body?.data?.status === 'no_text', `data.status is 'no_text' (got ${noTextRes.body?.data?.status})`);
    assert(noTextRes.body?.data?.summary === '', 'Summary is empty for no_text document.');
    assert(noTextRes.body?.data?.char_count === 0, 'char_count is 0 for no_text document.');

    // ------------------------------------------------------------------
    // SCENARIO 10: Test 8 — Corrupted File Handled Safely (failed)
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 10] Test 8: Corrupted file handled safely (status: failed)...');
    const corruptBuffer = Buffer.from('%PDF-1.4 mock corrupt body that cannot be parsed by PyMuPDF');
    const corruptRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: corruptBuffer,
      fileName: 'corrupt.pdf',
      mimeType: 'application/pdf',
    });
    assert(corruptRes.status === 200, `Status code is 200 (got ${corruptRes.status})`);
    assert(corruptRes.body?.data?.status === 'failed', `data.status is 'failed' (got ${corruptRes.body?.data?.status})`);
    assert(corruptRes.body?.data?.summary === '', 'Summary is empty for failed document.');

    // ------------------------------------------------------------------
    // SCENARIO 11: Test 9 — Search Service Unavailable / Timeout (503)
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 11] Test 9: Search service unavailable returns graceful HTTP 503...');
    const originalSearchUrl = env.searchServiceUrl;
    try {
      // Temporarily set searchServiceUrl to closed port on localhost
      env.searchServiceUrl = 'http://127.0.0.1:59999';

      const offlineRes = await sendMultipartRequest('/api/documents/suggest-description', {
        token: staffToken,
        fileBuffer: VALID_TEXT_PDF,
        fileName: 'test_offline.pdf',
        mimeType: 'application/pdf',
      });

      assert(offlineRes.status === 503, `Status code is 503 (got ${offlineRes.status})`);
      assert(
        offlineRes.body?.error?.code === 'SERVICE_UNAVAILABLE',
        `Error code is 'SERVICE_UNAVAILABLE' (got ${offlineRes.body?.error?.code})`
      );
      assert(
        typeof offlineRes.body?.error?.message === 'string' &&
          offlineRes.body.error.message.includes('Layanan ringkasan otomatis sedang tidak tersedia'),
        'Helpful human-readable error message returned without stack trace leakage.'
      );
    } finally {
      env.searchServiceUrl = originalSearchUrl;
    }

    // ------------------------------------------------------------------
    // SCENARIO 12: Test 10 — File Size Exceeding 25 MB Limit (400)
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 12] Test 10: File size exceeding 25 MB limit rejected with HTTP 400...');
    // Create 26 MB buffer in memory (26 * 1024 * 1024 bytes)
    const oversizedBuffer = Buffer.alloc(26 * 1024 * 1024, 0x20); // 26 MB filled with space
    const oversizedRes = await sendMultipartRequest('/api/documents/suggest-description', {
      token: staffToken,
      fileBuffer: oversizedBuffer,
      fileName: 'large.pdf',
      mimeType: 'application/pdf',
    });
    assert(oversizedRes.status === 400, `Status code for oversized file is 400 (got ${oversizedRes.status})`);
    assert(
      oversizedRes.body?.error?.code === 'VALIDATION_ERROR',
      `Error code is 'VALIDATION_ERROR' for oversized file (got ${oversizedRes.body?.error?.code})`
    );

    // ------------------------------------------------------------------
    // SCENARIO 13: Test 11 — Zero Database Mutation Verification
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 13] Test 11: Endpoint does NOT create database records or trigger indexing...');
    const [finalRows] = await pool.query('SELECT COUNT(*) AS total FROM documents');
    const finalDocCount = finalRows[0].total;
    assert(
      finalDocCount === initialDocCount,
      `Database document count unchanged (before: ${initialDocCount}, after: ${finalDocCount}). Exactly 0 database rows created.`
    );

    // ------------------------------------------------------------------
    // SCENARIO 14: Test 12 — Zero Disk Leakage (No Orphan Files)
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 14] Test 12: Zero disk leakage (memory-only processing verified)...');
    const finalUploadCount = countFilesInDir(isolation.uploadDir);
    assert(
      finalUploadCount === initialUploadCount,
      `Upload directory files count unchanged (before: ${initialUploadCount}, after: ${finalUploadCount}). Exactly 0 orphan files created on disk.`
    );

    // ------------------------------------------------------------------
    // SCENARIO 15: Test 13 — Normal Document Upload Pipeline Preserved
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 15] Test 13: Normal document upload pipeline preserved without regression...');
    // 15a: Normal upload unauthenticated returns 401
    const normalUploadUnauth = await sendMultipartRequest('/api/documents', {
      fileBuffer: VALID_TEXT_PDF,
      fileName: 'normal.pdf',
      mimeType: 'application/pdf',
    });
    assert(
      normalUploadUnauth.status === 401,
      `Normal upload without token returns 401 (got ${normalUploadUnauth.status})`
    );

    // 15b: Normal upload without file returns 400 validation error
    const normalUploadNoFile = await sendMultipartRequest('/api/documents', {
      token: staffToken,
      omitFile: true,
    });
    assert(
      normalUploadNoFile.status === 400,
      `Normal upload without file returns 400 (got ${normalUploadNoFile.status})`
    );
    assert(
      normalUploadNoFile.body?.error?.message === 'Berkas dokumen wajib diunggah.',
      `Normal upload validation message preserved: "${normalUploadNoFile.body?.error?.message}"`
    );

    // ------------------------------------------------------------------
    // SCENARIO 16: Test 14 — Development CORS Origin Support
    // ------------------------------------------------------------------
    console.log('\n[SCENARIO 16] Test 14: Development CORS Origin Support (localhost & 127.0.0.1)...');
    const corsLocalhostRes = await fetch(`${baseUrl}/api/documents/suggest-description`, {
      method: 'OPTIONS',
      headers: {
        'Origin': 'http://localhost:3000',
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert(
      corsLocalhostRes.headers.get('access-control-allow-origin') === 'http://localhost:3000',
      'CORS permits http://localhost:3000'
    );
    assert(
      corsLocalhostRes.headers.get('access-control-allow-credentials') === 'true',
      'CORS permits credentials for http://localhost:3000'
    );

    const corsIpRes = await fetch(`${baseUrl}/api/documents/suggest-description`, {
      method: 'OPTIONS',
      headers: {
        'Origin': 'http://127.0.0.1:3000',
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert(
      corsIpRes.headers.get('access-control-allow-origin') === 'http://127.0.0.1:3000',
      'CORS permits http://127.0.0.1:3000 in development'
    );
    assert(
      corsIpRes.headers.get('access-control-allow-credentials') === 'true',
      'CORS permits credentials for http://127.0.0.1:3000'
    );

    const corsBlockedRes = await fetch(`${baseUrl}/api/documents/suggest-description`, {
      method: 'OPTIONS',
      headers: {
        'Origin': 'http://unauthorized-domain.com',
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert(
      !corsBlockedRes.headers.get('access-control-allow-origin'),
      'CORS strictly rejects unauthorized origin http://unauthorized-domain.com'
    );

  } catch (err) {
    console.error('\n[FATAL TEST RUNNER ERROR]:', err);
    testsFailed++;
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await pool.end();

    console.log('\n======================================================================');
    console.log(` TEST SUMMARY: MODULE 10 SLICE 2`);
    console.log(` Total Assertions: ${testsPassed + testsFailed}`);
    console.log(` Passed: ${testsPassed}`);
    console.log(` Failed: ${testsFailed}`);
    console.log('======================================================================\n');

    if (testsFailed > 0) {
      process.exit(1);
    }
  }
}

runTests();
