'use strict';

/**
 * scripts/test-modul-4a.js
 * Automated test suite for Modul 4A: Backend Extension & Program Regression Protection.
 */

// Force test environment mode before any module loading
process.env.NODE_ENV = 'test';

const path = require('path');
const fs = require('fs');
const pool = require('../src/db/pool');
const env = require('../src/config/env');
const documentService = require('../src/services/document.service');
const { ROLE_ID } = require('../src/constants/roles');
const { ALLOWED_MODULES, DIVISION_SECTION_PERMISSIONS } = require('../src/constants/permissions');
const { assertTestDatabaseIsolated } = require('../src/utils/testGuard');

let testsPassed = 0;
let testsFailed = 0;
const createdDocIds = [];
const createdTempFiles = [];

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    testsPassed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    testsFailed++;
  }
}

async function createTestFile(name, content = 'Mock test content for Module 4A physical file test') {
  const uploadRoot = path.resolve(env.upload.dir);
  const yearFolder = new Date().getUTCFullYear().toString();
  const targetDir = path.join(uploadRoot, 'documents', yearFolder);
  
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const filename = `test-${Date.now()}-${name}`;
  const filePath = path.join(targetDir, filename);
  await fs.promises.writeFile(filePath, content);
  createdTempFiles.push(filePath);

  return {
    path: filePath,
    filename: filename,
    originalname: name,
    mimetype: 'application/pdf',
    size: Buffer.byteLength(content),
  };
}

async function run() {
  console.log('===============================================================');
  console.log('RUNNING MODUL 4A BACKEND EXTENSION & REGRESSION TEST SUITE');
  console.log('===============================================================\n');

  // 0. Preflight safety guard: enforce test isolation before any DB query or file write
  await assertTestDatabaseIsolated(pool);

  const adminUser = { user_id: 1, role_id: ROLE_ID.ADMIN };
  const staffProgram1User = { user_id: 12, role_id: ROLE_ID.STAFF }; // Ramel: Division 1

  // -----------------------------------------------------------------
  // 1. Module Constants & Permissions Matrix Verification
  // -----------------------------------------------------------------
  console.log('--- 1. Constants & Permission Matrix ---');
  assert(
    ALLOWED_MODULES.includes('program') &&
      ALLOWED_MODULES.includes('knowledge_center') &&
      ALLOWED_MODULES.includes('sop'),
    'ALLOWED_MODULES contains program, knowledge_center, and sop'
  );
  assert(
    DIVISION_SECTION_PERMISSIONS[1][0] === 1 &&
      DIVISION_SECTION_PERMISSIONS[5][0] === 8 &&
      DIVISION_SECTION_PERMISSIONS[7].includes(6) &&
      DIVISION_SECTION_PERMISSIONS[7].includes(10) &&
      DIVISION_SECTION_PERMISSIONS[9].includes(5) &&
      DIVISION_SECTION_PERMISSIONS[9].includes(7),
    'DIVISION_SECTION_PERMISSIONS correctly maps multi-section authorities'
  );

  // -----------------------------------------------------------------
  // 2. getDocuments Catalog & Filtering
  // -----------------------------------------------------------------
  console.log('\n--- 2. getDocuments Catalog & Validation ---');
  try {
    const defaultCatalog = await documentService.getDocuments({});
    assert(defaultCatalog && Array.isArray(defaultCatalog.items), 'getDocuments({}) defaults safely to program');
  } catch (err) {
    assert(false, `getDocuments({}) failed: ${err.message}`);
  }

  try {
    const programCatalog = await documentService.getDocuments({ module: 'program' });
    assert(
      programCatalog && programCatalog.items.every((d) => d.module === 'program'),
      'getDocuments({ module: "program" }) only returns program documents'
    );
  } catch (err) {
    assert(false, `getDocuments({ module: "program" }) failed: ${err.message}`);
  }

  try {
    await documentService.getDocuments({ module: 'invalid_mod' });
    assert(false, 'getDocuments with invalid module should have thrown 400');
  } catch (err) {
    assert(err.status === 400 && err.code === 'VALIDATION_ERROR', 'getDocuments with invalid module throws 400 VALIDATION_ERROR');
  }

  // -----------------------------------------------------------------
  // 3. Module & Section Mismatch Validation on Upload
  // -----------------------------------------------------------------
  console.log('\n--- 3. Module & Section Mismatch Validation on Upload ---');
  try {
    const dummyFile = await createTestFile('test-mismatch.pdf');
    await documentService.uploadDocument({
      user: adminUser,
      file: dummyFile,
      body: {
        title: 'Mismatched Module Doc',
        module: 'knowledge_center',
        section_id: 1, // Section 1 belongs to 'program'
        category_id: 1,
        year: 2026,
      },
    });
    assert(false, 'Uploading KC doc with Program section should fail');
  } catch (err) {
    assert(
      err.status === 400 && err.message.includes('tidak termasuk dalam modul'),
      'Reject upload when section does not belong to specified module'
    );
  }

  try {
    const dummyFile = await createTestFile('test-invalid-mod.pdf');
    await documentService.uploadDocument({
      user: adminUser,
      file: dummyFile,
      body: {
        title: 'Invalid Module Doc',
        module: 'finance_center',
        section_id: 1,
        category_id: 1,
        year: 2026,
      },
    });
    assert(false, 'Uploading with invalid module should fail');
  } catch (err) {
    assert(err.status === 400 && err.code === 'VALIDATION_ERROR', 'Reject upload when module name is invalid');
  }

  // -----------------------------------------------------------------
  // 4. Admin Upload across all 3 modules
  // -----------------------------------------------------------------
  console.log('\n--- 4. Admin Upload Across All 3 Modules ---');
  let adminProgDocId, adminKcDocId, adminSopDocId;

  try {
    const f1 = await createTestFile('admin-program.pdf');
    const resProg = await documentService.uploadDocument({
      user: adminUser,
      file: f1,
      body: {
        title: 'Admin Program Doc 2026',
        module: 'program',
        section_id: 1,
        category_id: 1,
        year: 2026,
      },
    });
    adminProgDocId = resProg.document_id;
    createdDocIds.push(adminProgDocId);
    assert(adminProgDocId > 0, 'Admin successfully uploaded document to Program module');
  } catch (err) {
    assert(false, `Admin upload to Program failed: ${err.message}`);
  }

  try {
    const f2 = await createTestFile('admin-kc.pdf');
    const resKc = await documentService.uploadDocument({
      user: adminUser,
      file: f2,
      body: {
        title: 'Admin Knowledge Center Doc 2026',
        module: 'knowledge_center',
        section_id: 6, // Media & Komunikasi
        category_id: 1,
        year: 2026,
      },
    });
    adminKcDocId = resKc.document_id;
    createdDocIds.push(adminKcDocId);
    assert(adminKcDocId > 0, 'Admin successfully uploaded document to Knowledge Center module');
  } catch (err) {
    assert(false, `Admin upload to KC failed: ${err.message}`);
  }

  try {
    const f3 = await createTestFile('admin-sop.pdf');
    const resSop = await documentService.uploadDocument({
      user: adminUser,
      file: f3,
      body: {
        title: 'Admin SOP Doc 2026',
        module: 'sop',
        section_id: 8, // Keuangan
        category_id: 1,
        year: 2026,
      },
    });
    adminSopDocId = resSop.document_id;
    createdDocIds.push(adminSopDocId);
    assert(adminSopDocId > 0, 'Admin successfully uploaded document to SOP module');
  } catch (err) {
    assert(false, `Admin upload to SOP failed: ${err.message}`);
  }

  // -----------------------------------------------------------------
  // 5. Staff Authorization (Allowed vs Forbidden)
  // -----------------------------------------------------------------
  console.log('\n--- 5. Staff Upload Authorization ---');
  let staffProgDocId;

  // Staff Div 1 uploading to Section 1 (Program) -> Allowed
  try {
    const fStaff = await createTestFile('staff-prog-ok.pdf');
    const resStaff = await documentService.uploadDocument({
      user: staffProgram1User,
      file: fStaff,
      body: {
        title: 'Staff Program Doc Section 1',
        section_id: 1, // Tim Hutan dan Iklim
        category_id: 1,
        year: 2026,
      },
    });
    staffProgDocId = resStaff.document_id;
    createdDocIds.push(staffProgDocId);
    assert(staffProgDocId > 0, 'Staff Div 1 successfully uploaded to assigned Section 1');
  } catch (err) {
    assert(false, `Staff upload to Section 1 failed: ${err.message}`);
  }

  // Staff Div 1 uploading to Section 2 (Tim Komoditas) -> 403 Forbidden
  try {
    const fStaffCross = await createTestFile('staff-cross.pdf');
    await documentService.uploadDocument({
      user: staffProgram1User,
      file: fStaffCross,
      body: {
        title: 'Staff Cross Section Doc',
        section_id: 2, // Tim Komoditas Berkelanjutan
        category_id: 1,
        year: 2026,
      },
    });
    assert(false, 'Staff Div 1 should NOT be allowed to upload to Section 2');
  } catch (err) {
    assert(err.status === 403 && err.code === 'FORBIDDEN', 'Staff Div 1 rejected with 403 when uploading to Section 2');
  }

  // Staff Div 1 uploading to SOP Section 8 -> 400/403 Rejected
  try {
    const fStaffSop = await createTestFile('staff-sop.pdf');
    await documentService.uploadDocument({
      user: staffProgram1User,
      file: fStaffSop,
      body: {
        title: 'Staff Sop Section Doc',
        module: 'sop',
        section_id: 8,
        category_id: 1,
        year: 2026,
      },
    });
    assert(false, 'Staff Div 1 should NOT be allowed to upload to SOP');
  } catch (err) {
    assert(err.status === 403 && err.code === 'FORBIDDEN', 'Staff Div 1 rejected with 403 when uploading to SOP');
  }

  // -----------------------------------------------------------------
  // 6. getDocumentById & getDocumentForDownload across all 3 modules
  // -----------------------------------------------------------------
  console.log('\n--- 6. getDocumentById & getDocumentForDownload ---');
  try {
    const progDoc = await documentService.getDocumentById(adminProgDocId);
    assert(progDoc && progDoc.module === 'program', 'getDocumentById succeeds for Program document');

    const kcDoc = await documentService.getDocumentById(adminKcDocId);
    assert(kcDoc && kcDoc.module === 'knowledge_center', 'getDocumentById succeeds for KC document');

    const sopDoc = await documentService.getDocumentById(adminSopDocId);
    assert(sopDoc && sopDoc.module === 'sop', 'getDocumentById succeeds for SOP document');
  } catch (err) {
    assert(false, `getDocumentById failed: ${err.message}`);
  }

  try {
    const downloadProg = await documentService.getDocumentForDownload(adminProgDocId);
    assert(downloadProg && downloadProg.fileName, 'getDocumentForDownload succeeds for Program');

    const downloadKc = await documentService.getDocumentForDownload(adminKcDocId);
    assert(downloadKc && downloadKc.fileName, 'getDocumentForDownload succeeds for KC');

    const downloadSop = await documentService.getDocumentForDownload(adminSopDocId);
    assert(downloadSop && downloadSop.fileName, 'getDocumentForDownload succeeds for SOP');
  } catch (err) {
    assert(false, `getDocumentForDownload failed: ${err.message}`);
  }

  // -----------------------------------------------------------------
  // 7. updateDocument Authorization
  // -----------------------------------------------------------------
  console.log('\n--- 7. updateDocument Authorization ---');
  // Admin update -> Allowed
  try {
    const updateRes = await documentService.updateDocument({
      documentId: adminKcDocId,
      user: adminUser,
      body: { title: 'Admin Knowledge Center Doc 2026 (Updated)' },
    });
    assert(updateRes && updateRes.updated, 'Admin can update document in KC module');
  } catch (err) {
    assert(false, `Admin update failed: ${err.message}`);
  }

  // Staff owner update in own section -> Allowed
  try {
    const staffUpdateRes = await documentService.updateDocument({
      documentId: staffProgDocId,
      user: staffProgram1User,
      body: { title: 'Staff Program Doc Section 1 (Updated)' },
    });
    assert(staffUpdateRes && staffUpdateRes.updated, 'Staff owner can update own document');
  } catch (err) {
    assert(false, `Staff owner update failed: ${err.message}`);
  }

  // Staff trying to edit someone else's document -> 403 Forbidden
  try {
    await documentService.updateDocument({
      documentId: adminProgDocId,
      user: staffProgram1User,
      body: { title: 'Hacked Title' },
    });
    assert(false, 'Staff should not be allowed to update another user document');
  } catch (err) {
    assert(err.status === 403 && err.code === 'FORBIDDEN', 'Staff rejected with 403 when editing other user document');
  }

  // -----------------------------------------------------------------
  // 8. deleteDocument Authorization
  // -----------------------------------------------------------------
  console.log('\n--- 8. deleteDocument Authorization ---');
  // Staff tries delete -> 403 Forbidden
  try {
    await documentService.deleteDocument({
      documentId: staffProgDocId,
      user: staffProgram1User,
    });
    assert(false, 'Staff should not be allowed to delete document');
  } catch (err) {
    assert(err.status === 403 && err.code === 'FORBIDDEN', 'Staff rejected with 403 on deleteDocument');
  }

  // Admin delete -> Allowed
  for (const docId of [adminProgDocId, adminKcDocId, adminSopDocId, staffProgDocId]) {
    try {
      const delRes = await documentService.deleteDocument({
        documentId: docId,
        user: adminUser,
      });
      assert(delRes && delRes.message, `Admin successfully deleted document ${docId}`);
    } catch (err) {
      assert(false, `Admin failed to delete document ${docId}: ${err.message}`);
    }
  }

  // -----------------------------------------------------------------
  // 9. Program Regression Verification
  // -----------------------------------------------------------------
  console.log('\n--- 9. Program Regression Verification ---');
  const programListing = await documentService.getDocuments({ module: 'program' });
  assert(
    programListing && Array.isArray(programListing.items),
    'Program document catalog remains completely operational'
  );

  // Clean up any remaining temp files
  for (const tempPath of createdTempFiles) {
    if (fs.existsSync(tempPath)) {
      try {
        fs.unlinkSync(tempPath);
      } catch {}
    }
  }

  console.log('\n===============================================================');
  console.log(`TEST SUMMARY: ${testsPassed} PASSED, ${testsFailed} FAILED`);
  console.log('===============================================================');

  await pool.end().catch(() => {});
  process.exit(testsFailed === 0 ? 0 : 1);
}

run().catch(async (err) => {
  console.error('Fatal test error:', err);
  await pool.end().catch(() => {});
  process.exit(1);
});
