'use strict';

/**
 * backend/scripts/test-modul-7-document.js
 * Standalone, comprehensive automated test suite for Weekly Meeting Document Attachments (Module 7).
 *
 * Verifies:
 * 1. Authentication & Role Guards (Admin vs Staff vs Guest)
 * 2. File Format Whitelist (Only PDF & DOCX allowed)
 * 3. Deep File Structure Inspection & Anti-Spoofing (PDF signature & DOCX OpenXML via yauzl)
 * 4. File Size Limits (10 MiB limit enforcement)
 * 5. First Document Upload (201 Created, DB record, disk file creation)
 * 6. Meeting Detail Synchronization (GET /api/weekly-meetings/:id includes document object or null)
 * 7. Document Replacement Flow (200 OK, new file saved, old file unlinked from disk, DB updated)
 * 8. Document Download (Content-Disposition, MIME, binary stream for Staff & Admin)
 * 9. Document Deletion (200 OK, DB record deleted, physical file unlinked, subsequent GET is 404)
 * 10. Cascade Cleanup on Meeting Deletion (meeting deleted -> document DB row removed & physical file unlinked)
 * 11. Strict Test Isolation & Operational Data Protection
 */

// Force test environment mode before any module loading
process.env.NODE_ENV = 'test';

const fs = require('fs');
const path = require('path');
const http = require('http');
const app = require('../src/app');
const pool = require('../src/db/pool');
const env = require('../src/config/env');
const { signAccessToken } = require('../src/utils/tokens');
const { ROLE_ID } = require('../src/constants/roles');
const { assertTestDatabaseIsolated } = require('../src/utils/testGuard');

let server;
let baseUrl;

let passCount = 0;
let failCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passCount++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failCount++;
  }
}

/**
 * Minimal CRC-32 calculation for ZIP generator.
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

/**
 * Creates a minimal valid ZIP archive Buffer containing specified entries (stored uncompressed).
 *
 * @param {Array<{ name: string, content: string|Buffer }>} entries
 * @returns {Buffer}
 */
function createMinimalZip(entries) {
  const localHeaders = [];
  const centralHeaders = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const dataBuf = Buffer.isBuffer(entry.content) ? entry.content : Buffer.from(entry.content || '', 'utf8');
    const crc = crc32(dataBuf);
    const size = dataBuf.length;

    // Local File Header (30 bytes + name + data)
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); // PK\x03\x04
    lh.writeUInt16LE(20, 4); // version needed
    lh.writeUInt16LE(0, 6); // flags
    lh.writeUInt16LE(0, 8); // compression: 0 = Stored
    lh.writeUInt16LE(0, 10); // time
    lh.writeUInt16LE(0, 12); // date
    lh.writeUInt32LE(crc, 14); // crc32
    lh.writeUInt32LE(size, 18); // comp size
    lh.writeUInt32LE(size, 22); // uncomp size
    lh.writeUInt16LE(nameBuf.length, 26); // name length
    lh.writeUInt16LE(0, 28); // extra length

    localHeaders.push(Buffer.concat([lh, nameBuf, dataBuf]));

    // Central Directory Header (46 bytes + name)
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); // PK\x01\x02
    ch.writeUInt16LE(20, 4); // version made by
    ch.writeUInt16LE(20, 6); // version needed
    ch.writeUInt16LE(0, 8); // flags
    ch.writeUInt16LE(0, 10); // compression: 0 = Stored
    ch.writeUInt16LE(0, 12); // time
    ch.writeUInt16LE(0, 14); // date
    ch.writeUInt32LE(crc, 16); // crc32
    ch.writeUInt32LE(size, 20); // comp size
    ch.writeUInt32LE(size, 24); // uncomp size
    ch.writeUInt16LE(nameBuf.length, 28); // name length
    ch.writeUInt16LE(0, 30); // extra length
    ch.writeUInt16LE(0, 32); // comment length
    ch.writeUInt16LE(0, 34); // disk start
    ch.writeUInt16LE(0, 36); // internal attr
    ch.writeUInt32LE(0, 38); // external attr
    ch.writeUInt32LE(offset, 42); // local header offset

    centralHeaders.push(Buffer.concat([ch, nameBuf]));

    offset += 30 + nameBuf.length + size;
  }

  const localPart = Buffer.concat(localHeaders);
  const cdOffset = localPart.length;
  const cdPart = Buffer.concat(centralHeaders);
  const cdSize = cdPart.length;

  // End of Central Directory Record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // PK\x05\x06
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // start disk
  eocd.writeUInt16LE(entries.length, 8); // entries on disk
  eocd.writeUInt16LE(entries.length, 10); // total entries
  eocd.writeUInt32LE(cdSize, 12); // CD size
  eocd.writeUInt32LE(cdOffset, 16); // CD offset
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([localPart, cdPart, eocd]);
}

/**
 * Creates a valid DOCX Buffer containing required OpenXML structures:
 * [Content_Types].xml and word/document.xml.
 */
function createValidDocxBuffer() {
  return createMinimalZip([
    {
      name: '[Content_Types].xml',
      content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
    },
    {
      name: 'word/document.xml',
      content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Notulensi Rapat</w:t></w:r></w:p></w:body></w:document>',
    },
  ]);
}

/**
 * Creates a valid PDF Buffer with %PDF- header and %%EOF trailer.
 */
function createValidPdfBuffer(paddingSize = 0) {
  let content = '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  if (paddingSize > 0) {
    const pad = '% ' + 'X'.repeat(paddingSize) + '\n';
    content += pad;
  }
  content += 'xref\n0 2\n0000000000 65535 f \n0000000009 00000 n \ntrailer\n<< /Size 2 /Root 1 0 R >>\nstartxref\n50\n%%EOF\n';
  return Buffer.from(content, 'latin1');
}

/**
 * Low-level HTTP request helper for testing JSON & Multipart endpoints.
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
      {
        method,
        headers,
      },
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

    if (body) {
      req.write(body);
    }
    req.end();
  });
}

let isPoolClosed = false;
async function safeClosePool() {
  if (isPoolClosed) return;
  isPoolClosed = true;
  try {
    await pool.end();
  } catch {
    // Ignore error if pool was already closed or not connected
  }
}

async function run() {
  console.log('==================================================================');
  console.log('TEST SUITE: Weekly Meeting Document Attachments (Module 7)');
  console.log('==================================================================\n');

  // 0. Preflight safety guard: enforce test isolation before ANY mutation or query
  await assertTestDatabaseIsolated(pool);

  let testMeetingId = null;
  let adminToken = null;
  let staffToken = null;

  await new Promise((resolve) => {
    server = http.createServer(app).listen(0, () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      console.log(`Test server running at ${baseUrl}\n`);
      resolve();
    });
  });

  try {
    // -------------------------------------------------------------------------
    // Setup Test Context & Users
    // -------------------------------------------------------------------------
    console.log('--- 0. Setup Tokens and Test Meeting ---');

    adminToken = signAccessToken({
      userId: 1,
      roleId: ROLE_ID.ADMIN,
    });

    staffToken = signAccessToken({
      userId: 2,
      roleId: ROLE_ID.STAFF,
    });

    // Create an isolated test meeting
    const [meetingResult] = await pool.query(
      `INSERT INTO weekly_meetings (user_id, meeting_date, agenda, summary)
       VALUES (?, '2026-10-23', 'Uji Coba Otomatis Dokumen Notulensi', 'Ringkasan uji coba dokumen notulensi')`,
      [1]
    );
    testMeetingId = meetingResult.insertId;
    console.log(`  Isolated test meeting created with ID: ${testMeetingId}`);

    // Verify initial detail returns document: null
    const initialDetail = await request(`/api/weekly-meetings/${testMeetingId}`, {
      token: staffToken,
    });
    assert(initialDetail.status === 200, 'GET /api/weekly-meetings/:id returns 200');
    assert(initialDetail.body?.data?.document === null, 'Initial detail returns document: null');

    // -------------------------------------------------------------------------
    // 1. Authentication & Role Guards
    // -------------------------------------------------------------------------
    console.log('\n--- 1. Testing Authentication & Role Authorization ---');

    const validPdfBuffer = createValidPdfBuffer();

    // Unauthenticated upload rejected with 401
    const unauthUpload = await request(`/api/weekly-meetings/${testMeetingId}/document`, {
      method: 'PUT',
      formData: {
        file: {
          filename: 'notulensi.pdf',
          contentType: 'application/pdf',
          buffer: validPdfBuffer,
        },
      },
    });
    assert(unauthUpload.status === 401, 'Unauthenticated PUT returns 401 UNAUTHENTICATED');

    // Invalid role upload rejected with 403
    const invalidRoleToken = signAccessToken({ userId: 9999, roleId: 999 });
    const invalidRoleUpload = await request(`/api/weekly-meetings/${testMeetingId}/document`, {
      method: 'PUT',
      token: invalidRoleToken,
      formData: {
        file: {
          filename: 'notulensi.pdf',
          contentType: 'application/pdf',
          buffer: validPdfBuffer,
        },
      },
    });
    assert(invalidRoleUpload.status === 403, 'Invalid role PUT returns 403 FORBIDDEN');

    // Unauthenticated download rejected with 401
    const unauthDownload = await request(`/api/weekly-meetings/${testMeetingId}/document/download`);
    assert(unauthDownload.status === 401, 'Unauthenticated GET download returns 401 UNAUTHENTICATED');

    // Invalid role delete rejected with 403
    const invalidRoleDelete = await request(`/api/weekly-meetings/${testMeetingId}/document`, {
      method: 'DELETE',
      token: invalidRoleToken,
    });
    assert(invalidRoleDelete.status === 403, 'Invalid role DELETE returns 403 FORBIDDEN');

    // -------------------------------------------------------------------------
    // 2. Format Whitelist Rejection
    // -------------------------------------------------------------------------
    console.log('\n--- 2. Testing Extension & MIME Whitelist ---');

    // Disallowed extension (.js)
    const jsUpload = await request(`/api/weekly-meetings/${testMeetingId}/document`, {
      method: 'PUT',
      token: adminToken,
      formData: {
        file: {
          filename: 'script.js',
          contentType: 'application/javascript',
          buffer: Buffer.from('console.log("malicious")'),
        },
      },
    });
    assert(jsUpload.status === 400, 'Uploading .js file returns 400 VALIDATION_ERROR');

    // Disallowed extension (.png)
    const pngUpload = await request(`/api/weekly-meetings/${testMeetingId}/document`, {
      method: 'PUT',
      token: adminToken,
      formData: {
        file: {
          filename: 'photo.png',
          contentType: 'image/png',
          buffer: Buffer.from('\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR...'),
        },
      },
    });
    assert(pngUpload.status === 400, 'Uploading .png as document returns 400 VALIDATION_ERROR');

    // -------------------------------------------------------------------------
    // 3. Deep File Inspection & Anti-Spoofing
    // -------------------------------------------------------------------------
    console.log('\n--- 3. Testing Deep File Inspection & Anti-Spoofing ---');

    // Fake PDF: Plain text disguised as PDF
    const fakePdf = await request(`/api/weekly-meetings/${testMeetingId}/document`, {
      method: 'PUT',
      token: adminToken,
      formData: {
        file: {
          filename: 'fake.pdf',
          contentType: 'application/pdf',
          buffer: Buffer.from('This is a text file renamed to .pdf'),
        },
      },
    });
    assert(fakePdf.status === 400, 'Fake PDF (text disguised as .pdf) rejected with 400');

    // Fake DOCX: Corrupt text disguised as DOCX
    const fakeDocxText = await request(`/api/weekly-meetings/${testMeetingId}/document`, {
      method: 'PUT',
      token: adminToken,
      formData: {
        file: {
          filename: 'fake.docx',
          contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          buffer: Buffer.from('This is not a zip or docx archive'),
        },
      },
    });
    assert(fakeDocxText.status === 400, 'Fake DOCX (corrupt/non-zip text disguised as .docx) rejected with 400');

    // Fake DOCX: Valid ZIP but lacking required OpenXML entries ([Content_Types].xml and word/document.xml)
    const nonOpenXmlZip = createMinimalZip([
      { name: 'readme.txt', content: 'Just a text file in a zip' },
    ]);
    const fakeDocxZip = await request(`/api/weekly-meetings/${testMeetingId}/document`, {
      method: 'PUT',
      token: adminToken,
      formData: {
        file: {
          filename: 'not_word.docx',
          contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          buffer: nonOpenXmlZip,
        },
      },
    });
    assert(fakeDocxZip.status === 400, 'ZIP without OpenXML structure rejected with 400');

    // -------------------------------------------------------------------------
    // 4. File Size Limits (10 MiB)
    // -------------------------------------------------------------------------
    console.log('\n--- 4. Testing File Size Limits ---');

    // 10 MiB + 1 byte
    const oversizedBuffer = Buffer.alloc(10 * 1024 * 1024 + 1, 'A');
    const oversizeRes = await request(`/api/weekly-meetings/${testMeetingId}/document`, {
      method: 'PUT',
      token: adminToken,
      formData: {
        file: {
          filename: 'huge.pdf',
          contentType: 'application/pdf',
          buffer: oversizedBuffer,
        },
      },
    });
    assert(oversizeRes.status === 400, 'File > 10 MiB (10 MiB + 1 byte) rejected with 400 LIMIT_FILE_SIZE');

    // -------------------------------------------------------------------------
    // 5. First Document Upload (PDF)
    // -------------------------------------------------------------------------
    console.log('\n--- 5. Testing First Document Upload Lifecycle (PDF) ---');

    const firstUploadRes = await request(`/api/weekly-meetings/${testMeetingId}/document`, {
      method: 'PUT',
      token: adminToken,
      formData: {
        file: {
          filename: 'Notulensi_Rapat_Koordinasi.pdf',
          contentType: 'application/pdf',
          buffer: validPdfBuffer,
        },
      },
    });

    assert(firstUploadRes.status === 201, 'First upload returns 201 Created');
    const uploadData = firstUploadRes.body?.data;
    assert(uploadData?.file_name === 'Notulensi_Rapat_Koordinasi.pdf', 'Returned correct file_name in data');
    assert(uploadData?.file_type === 'application/pdf', 'Returned correct file_type');
    assert(uploadData?.file_size === validPdfBuffer.length, 'Returned exact file_size');
    assert(uploadData?.meeting_id === testMeetingId, 'Document linked to meeting_id');
    assert(uploadData?.uploader?.user_id === 1, 'Document recorded uploader user_id = 1');
    assert(
      uploadData?.download_url === `/api/weekly-meetings/${testMeetingId}/document/download`,
      'Returned download_url'
    );
    const documentId = uploadData?.document_id;
    assert(typeof documentId === 'number' && documentId > 0, 'Returned valid numeric document_id');

    // Verify row in database
    const [dbDocRows] = await pool.query(
      'SELECT * FROM meeting_documents WHERE meeting_id = ?',
      [testMeetingId]
    );
    assert(dbDocRows.length === 1, 'Exactly 1 row stored in meeting_documents table');
    const firstFilePath = dbDocRows[0]?.file_path;
    const physicalDiskPath1 = path.resolve(env.upload.dir, firstFilePath);
    assert(fs.existsSync(physicalDiskPath1), 'Physical PDF file exists on disk in uploads directory');

    // -------------------------------------------------------------------------
    // 6. Meeting Detail Synchronization
    // -------------------------------------------------------------------------
    console.log('\n--- 6. Testing Meeting Detail Synchronization ---');

    const detailWithDoc = await request(`/api/weekly-meetings/${testMeetingId}`, {
      token: staffToken,
    });
    assert(detailWithDoc.status === 200, 'GET /api/weekly-meetings/:id accessible by Staff');
    assert(detailWithDoc.body?.data?.document !== null, 'Detail contains non-null document object');
    assert(
      detailWithDoc.body?.data?.document?.file_name === 'Notulensi_Rapat_Koordinasi.pdf',
      'Detail document has correct file_name'
    );
    assert(
      detailWithDoc.body?.data?.document?.download_url === `/api/weekly-meetings/${testMeetingId}/document/download`,
      'Detail document has correct download_url'
    );
    assert(
      detailWithDoc.body?.data?.document?.uploader?.user_id === 1,
      'Detail document has correct uploader info'
    );

    // -------------------------------------------------------------------------
    // 7. Document Replacement Flow (DOCX)
    // -------------------------------------------------------------------------
    console.log('\n--- 7. Testing Document Replacement (Replace Flow - DOCX) ---');

    const validDocxBuffer = createValidDocxBuffer();

    const replaceRes = await request(`/api/weekly-meetings/${testMeetingId}/document`, {
      method: 'PUT',
      token: staffToken,
      formData: {
        file: {
          filename: 'Revisi_Notulensi_Rapat_Final.docx',
          contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          buffer: validDocxBuffer,
        },
      },
    });

    assert(replaceRes.status === 200, 'Staff replacing existing document returns 200 OK (Full CRUD)');
    const replaceData = replaceRes.body?.data;
    assert(
      replaceData?.file_name === 'Revisi_Notulensi_Rapat_Final.docx',
      'File name updated to new DOCX'
    );
    assert(replaceData?.document_id === documentId, 'Document ID maintained across replacement');

    // Verify DB still has exactly 1 row
    const [dbDocRowsAfterReplace] = await pool.query(
      'SELECT * FROM meeting_documents WHERE meeting_id = ?',
      [testMeetingId]
    );
    assert(dbDocRowsAfterReplace.length === 1, 'Database strictly enforces 1 active document per meeting');
    const secondFilePath = dbDocRowsAfterReplace[0]?.file_path;
    const physicalDiskPath2 = path.resolve(env.upload.dir, secondFilePath);
    assert(fs.existsSync(physicalDiskPath2), 'New DOCX physical file exists on disk');
    assert(!fs.existsSync(physicalDiskPath1), 'Old PDF physical file was safely unlinked after replacement');

    // -------------------------------------------------------------------------
    // 8. Document Download
    // -------------------------------------------------------------------------
    console.log('\n--- 8. Testing Document Download ---');

    // Staff download
    const staffDownload = await request(`/api/weekly-meetings/${testMeetingId}/document/download`, {
      token: staffToken,
    });
    assert(staffDownload.status === 200, 'Staff can download document (HTTP 200)');
    assert(
      staffDownload.headers['content-disposition']?.includes('attachment'),
      'Content-Disposition includes attachment'
    );
    assert(
      staffDownload.headers['content-disposition']?.includes('Revisi_Notulensi_Rapat_Final.docx'),
      'Content-Disposition includes original filename'
    );
    assert(staffDownload.rawBuffer.length === validDocxBuffer.length, 'Received non-empty binary buffer');

    // Admin download
    const adminDownload = await request(`/api/weekly-meetings/${testMeetingId}/document/download`, {
      token: adminToken,
    });
    assert(adminDownload.status === 200, 'Admin can also download document (HTTP 200)');

    // -------------------------------------------------------------------------
    // 9. Document Deletion
    // -------------------------------------------------------------------------
    console.log('\n--- 9. Testing Document Deletion ---');

    const deleteRes = await request(`/api/weekly-meetings/${testMeetingId}/document`, {
      method: 'DELETE',
      token: staffToken,
    });
    assert(deleteRes.status === 200, 'Staff DELETE /:id/document returns 200 OK (Full CRUD)');
    assert(deleteRes.body?.data?.meeting_id === testMeetingId, 'Returned meeting_id in delete data');

    // Verify DB row deleted
    const [dbDocRowsAfterDelete] = await pool.query(
      'SELECT * FROM meeting_documents WHERE meeting_id = ?',
      [testMeetingId]
    );
    assert(dbDocRowsAfterDelete.length === 0, 'Document record removed from meeting_documents table');
    assert(!fs.existsSync(physicalDiskPath2), 'Physical DOCX file was safely unlinked from disk');

    // Verify detail reflects null document
    const detailAfterDelete = await request(`/api/weekly-meetings/${testMeetingId}`, {
      token: staffToken,
    });
    assert(detailAfterDelete.body?.data?.document === null, 'Meeting detail now reflects document: null');

    // Subsequent download returns 404
    const downloadAfterDelete = await request(`/api/weekly-meetings/${testMeetingId}/document/download`, {
      token: staffToken,
    });
    assert(downloadAfterDelete.status === 404, 'Download after deletion returns 404 NOT_FOUND');

    // Deleting again returns 404
    const deleteAgain = await request(`/api/weekly-meetings/${testMeetingId}/document`, {
      method: 'DELETE',
      token: adminToken,
    });
    assert(deleteAgain.status === 404, 'Deleting non-existent document returns 404 NOT_FOUND');

    // -------------------------------------------------------------------------
    // 10. Cascade Cleanup on Meeting Deletion
    // -------------------------------------------------------------------------
    console.log('\n--- 10. Testing Cascade Cleanup on Meeting Deletion ---');

    // Re-attach document
    const attachAgain = await request(`/api/weekly-meetings/${testMeetingId}/document`, {
      method: 'PUT',
      token: adminToken,
      formData: {
        file: {
          filename: 'Catatan_Untuk_Dihapus.pdf',
          contentType: 'application/pdf',
          buffer: validPdfBuffer,
        },
      },
    });
    assert(attachAgain.status === 201, 'Re-attached document for cascade deletion test');

    const [rowsBeforeCascade] = await pool.query(
      'SELECT file_path FROM meeting_documents WHERE meeting_id = ?',
      [testMeetingId]
    );
    const cascadeFilePath = rowsBeforeCascade[0]?.file_path;
    const physicalCascadePath = path.resolve(env.upload.dir, cascadeFilePath);
    assert(fs.existsSync(physicalCascadePath), 'Document file exists prior to meeting deletion');

    // Delete entire meeting via Admin endpoint
    const deleteMeetingRes = await request(`/api/weekly-meetings/${testMeetingId}`, {
      method: 'DELETE',
      token: adminToken,
    });
    assert(deleteMeetingRes.status === 200, 'DELETE /api/weekly-meetings/:id returns 200 OK');

    // Verify meeting deleted
    const [checkMeeting] = await pool.query(
      'SELECT * FROM weekly_meetings WHERE meeting_id = ?',
      [testMeetingId]
    );
    assert(checkMeeting.length === 0, 'Meeting removed from weekly_meetings table');

    // Verify meeting_documents deleted via cascade
    const [checkDocCascade] = await pool.query(
      'SELECT * FROM meeting_documents WHERE meeting_id = ?',
      [testMeetingId]
    );
    assert(checkDocCascade.length === 0, 'meeting_documents row deleted via database cascade');

    // Verify physical file was unlinked by service
    assert(
      !fs.existsSync(physicalCascadePath),
      'Document physical file safely unlinked after meeting deletion'
    );

    // -------------------------------------------------------------------------
    // 11. Strict Test Isolation Verification
    // -------------------------------------------------------------------------
    console.log('\n--- 11. Verifying Strict Test Isolation ---');

    const [orphanCheck] = await pool.query(
      'SELECT * FROM meeting_documents WHERE meeting_id = ?',
      [testMeetingId]
    );
    assert(orphanCheck.length === 0, '0 test document records remain in database');

    testMeetingId = null; // Cleaned up
  } catch (err) {
    console.error('Fatal error during test execution:', err);
    failCount++;
  } finally {
    // Teardown safety in case of unexpected failure
    if (testMeetingId) {
      try {
        const [docs] = await pool.query('SELECT file_path FROM meeting_documents WHERE meeting_id = ?', [testMeetingId]);
        for (const d of docs) {
          const p = path.resolve(env.upload.dir, d.file_path);
          if (fs.existsSync(p)) fs.unlinkSync(p);
        }
        await pool.query('DELETE FROM weekly_meetings WHERE meeting_id = ?', [testMeetingId]);
      } catch (cleanupErr) {
        console.error('Teardown cleanup error:', cleanupErr.message);
      }
    }

    console.log('\n==================================================================');
    console.log(`TEST SUMMARY: ${passCount} PASSED, ${failCount} FAILED`);
    console.log('==================================================================\n');

    if (server) {
      server.close();
    }

    await safeClosePool();

    process.exit(failCount > 0 ? 1 : 0);
  }
}

run().catch(async (err) => {
  console.error('Fatal error during test run:', err);
  if (server) {
    server.close();
  }
  await safeClosePool();
  process.exit(1);
});
