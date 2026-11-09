'use strict';

/**
 * scripts/init-test-db.js
 * Isolated Test Database Inspection & Migration Assistant (Module 7 — Tahap 4C-3 Hardening).
 *
 * Responsibilities:
 * 1. CLI Validation: Strict argument checking (dry-run by default, --apply / --execute for execution, rejects unknown flags).
 * 2. Fail-Closed SQL Parser: Strict whitelist (only CREATE TABLE and safe SET are allowed; rejects unknown/destructive statements).
 * 3. Master Data Prerequisites: Verifies roles (Admin id 1, Staff id 2) and divisions (id 1, id 9) before any mutation.
 * 4. Schema Drift Detection: Verifies columns, data types, nullability, unique keys, and foreign keys if meeting_documents exists.
 * 5. Transactional DML: Test user insertions wrapped in database transactions (atomic commit / rollback) with identity conflict checks.
 * 6. Test Isolation Guard: Enforces NODE_ENV=test, active DB = madani_infosphere_test, isolated test upload directory.
 */

// Force test environment mode before any module loading
process.env.NODE_ENV = 'test';

const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const env = require('../src/config/env');
const pool = require('../src/db/pool');
const { assertTestDatabaseIsolated, REQUIRED_TEST_DB } = require('../src/utils/testGuard');

const SCHEMA_FILE = path.resolve(__dirname, '../../schema.sql');
const SEED_FILE = path.resolve(__dirname, '../../seed.sql');

/**
 * Validates CLI arguments strictly.
 * - No arguments: dry-run mode (read-only inspection).
 * - '--apply' or '--execute': explicit execution mode.
 * - Any other argument or multi-argument combination: throws error and exits.
 *
 * @param {Array<string>} argv - Process arguments slice.
 * @returns {{ isExecutionMode: boolean, modeName: string }}
 */
function parseCliArgs(argv) {
  if (argv.length === 0) {
    return { isExecutionMode: false, modeName: 'INSPECTION ONLY (DRY-RUN)' };
  }

  if (argv.length === 1 && (argv[0] === '--apply' || argv[0] === '--execute')) {
    return { isExecutionMode: true, modeName: 'EXECUTION (--apply)' };
  }

  const unknownArgs = argv.filter((a) => a !== '--apply' && a !== '--execute');
  const errorMsg =
    `[CLI_ERROR] Argumen CLI tidak valid: "${argv.join(' ')}".\n` +
    `  Argumen tidak dikenal: ${unknownArgs.map((a) => `"${a}"`).join(', ')}.\n` +
    `  Penggunaan yang diizinkan:\n` +
    `    - node backend/scripts/init-test-db.js          (Mode pemeriksaan read-only)\n` +
    `    - node backend/scripts/init-test-db.js --apply  (Mode eksekusi migrasi eksplisit)\n` +
    `  Kombinasi argumen tambahan atau tidak dikenal ditolak demi keselamatan data.`;
  console.error(errorMsg);
  process.exit(1);
}

/**
 * Robust SQL Statement Parser
 * Splits SQL content by semicolon while respecting string literals, backticks, and comments.
 *
 * @param {string} sqlContent
 * @returns {Array<string>}
 */
function parseSqlStatements(sqlContent) {
  // Strip BOM if present
  const content = sqlContent.replace(/^\uFEFF/, '');
  const lines = content.split(/\r?\n/);
  const filteredLines = [];

  for (const line of lines) {
    const trimmed = line.trim();
    // Exclude full-line comments
    if (trimmed.startsWith('--') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
      continue;
    }

    // Strip inline comments if outside of quotes
    let cleanLine = line;
    let inQuotes = false;
    let qChar = '';
    for (let c = 0; c < line.length - 1; c++) {
      const ch = line[c];
      const prev = c > 0 ? line[c - 1] : '';
      if ((ch === "'" || ch === '"' || ch === '`') && prev !== '\\') {
        if (!inQuotes) {
          inQuotes = true;
          qChar = ch;
        } else if (qChar === ch) {
          inQuotes = false;
          qChar = '';
        }
      }
      if (!inQuotes && ch === '-' && line[c + 1] === '-') {
        cleanLine = line.substring(0, c);
        break;
      }
    }

    if (cleanLine.trim().length > 0) {
      filteredLines.push(cleanLine);
    }
  }

  const cleanSql = filteredLines.join('\n');
  const statements = [];
  let currentStmt = '';
  let inString = false;
  let stringChar = '';

  for (let i = 0; i < cleanSql.length; i++) {
    const char = cleanSql[i];
    const prevChar = i > 0 ? cleanSql[i - 1] : '';

    if ((char === "'" || char === '"' || char === '`') && prevChar !== '\\') {
      if (!inString) {
        inString = true;
        stringChar = char;
      } else if (stringChar === char) {
        inString = false;
        stringChar = '';
      }
    }

    if (char === ';' && !inString) {
      const trimmed = currentStmt.trim();
      if (trimmed.length > 0) {
        statements.push(trimmed);
      }
      currentStmt = '';
    } else {
      currentStmt += char;
    }
  }

  const finalTrimmed = currentStmt.trim();
  if (finalTrimmed.length > 0) {
    statements.push(finalTrimmed);
  }

  return statements;
}

/**
 * Classifies an individual SQL statement using a strict fail-closed whitelist.
 * Any statement not explicitly recognized and permitted is classified as UNKNOWN_DISALLOWED (isUnsafe: true).
 *
 * @param {string} stmt
 * @returns {{ type: string, tableName?: string, isUnsafe: boolean, reason?: string, stmt: string }}
 */
function classifyStatement(stmt) {
  const normalized = stmt.trim();

  // 1. Explicitly Blacklisted & Forbidden Statements
  if (/^CREATE\s+DATABASE/i.test(normalized)) {
    return {
      type: 'CREATE_DATABASE',
      isUnsafe: true,
      reason: 'Perintah DDL CREATE DATABASE tidak diizinkan pada skrip inisialisasi.',
      stmt: normalized,
    };
  }

  if (/^USE\s+/i.test(normalized)) {
    return {
      type: 'USE_DATABASE',
      isUnsafe: true,
      reason: 'Perintah USE mengalihkan konteks target database secara berbahaya.',
      stmt: normalized,
    };
  }

  if (/^DROP\s+/i.test(normalized)) {
    return {
      type: 'DROP_STATEMENT',
      isUnsafe: true,
      reason: 'Perintah destruktif DROP dilarang mutlak.',
      stmt: normalized,
    };
  }

  if (/^TRUNCATE\s+/i.test(normalized)) {
    return {
      type: 'TRUNCATE_STATEMENT',
      isUnsafe: true,
      reason: 'Perintah destruktif TRUNCATE dilarang mutlak.',
      stmt: normalized,
    };
  }

  if (/^ALTER\s+/i.test(normalized)) {
    return {
      type: 'ALTER_STATEMENT',
      isUnsafe: true,
      reason: 'Perintah DDL ALTER tidak diizinkan dalam inisialisasi awal skema.',
      stmt: normalized,
    };
  }

  if (/^DELETE\s+/i.test(normalized)) {
    return {
      type: 'DELETE_STATEMENT',
      isUnsafe: true,
      reason: 'Perintah DML destruktif DELETE tidak diizinkan dalam file skema.',
      stmt: normalized,
    };
  }

  if (/^UPDATE\s+/i.test(normalized)) {
    return {
      type: 'UPDATE_STATEMENT',
      isUnsafe: true,
      reason: 'Perintah DML UPDATE tidak diizinkan dalam file skema.',
      stmt: normalized,
    };
  }

  // 2. Strict Whitelisted Statements
  const createTableMatch = normalized.match(/^CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?\s+`?([a-zA-Z0-9_]+)`?/i);
  if (createTableMatch) {
    return {
      type: 'CREATE_TABLE',
      tableName: createTableMatch[1],
      isUnsafe: false,
      stmt: normalized,
    };
  }

  if (/^SET\s+FOREIGN_KEY_CHECKS\s*=\s*[01]/i.test(normalized)) {
    return {
      type: 'SET_VARIABLE',
      isUnsafe: false,
      stmt: normalized,
    };
  }

  const createIndexMatch = normalized.match(/^CREATE\s+(?:UNIQUE\s+)?INDEX\s+`?([a-zA-Z0-9_]+)`?\s+ON\s+`?([a-zA-Z0-9_]+)`?/i);
  if (createIndexMatch) {
    return {
      type: 'CREATE_INDEX',
      indexName: createIndexMatch[1],
      tableName: createIndexMatch[2],
      isUnsafe: false,
      stmt: normalized,
    };
  }

  const insertMatch = normalized.match(/^INSERT\s+INTO\s+`?([a-zA-Z0-9_]+)`?/i);
  if (insertMatch) {
    return {
      type: 'INSERT',
      tableName: insertMatch[1],
      isUnsafe: false,
      stmt: normalized,
    };
  }

  // 3. Fail-Closed Default Fallback: Any unrecognized statement is rejected as unsafe
  return {
    type: 'UNKNOWN_DISALLOWED',
    isUnsafe: true,
    reason: 'Pernyataan SQL tidak dikenali oleh whitelist keselamatan inisialisasi (fail-closed).',
    stmt: normalized,
  };
}

/**
 * Validates the schema structure of an existing `meeting_documents` table to detect schema drift.
 *
 * @param {import('mysql2/promise').Pool} activePool
 * @param {string} targetDb
 * @returns {Promise<{ isValid: boolean, diffs: Array<string> }>}
 */
async function verifyExistingMeetingDocumentsStructure(activePool, targetDb) {
  const diffs = [];

  // 1. Verify Columns
  const [columnRows] = await activePool.query(
    `SELECT column_name, data_type, is_nullable, column_type, column_key
     FROM information_schema.columns
     WHERE table_schema = ? AND table_name = 'meeting_documents'
     ORDER BY ordinal_position ASC`,
    [targetDb]
  );

  const expectedColumns = {
    document_id: { type: 'int', nullable: 'NO', key: 'PRI' },
    meeting_id: { type: 'int', nullable: 'NO' },
    user_id: { type: 'int', nullable: 'NO' },
    file_name: { type: 'varchar', nullable: 'NO' },
    file_path: { type: 'varchar', nullable: 'NO' },
    file_type: { type: 'varchar', nullable: 'NO' },
    file_size: { type: 'int', nullable: 'NO' }, // int unsigned
    created_at: { type: 'timestamp', nullable: 'NO' },
    updated_at: { type: 'timestamp', nullable: 'NO' },
  };

  const actualColMap = new Map();
  for (const col of columnRows) {
    actualColMap.set(col.COLUMN_NAME || col.column_name, col);
  }

  for (const [colName, expected] of Object.entries(expectedColumns)) {
    const actual = actualColMap.get(colName);
    if (!actual) {
      diffs.push(`Kolom hilang: '${colName}' tidak ditemukan pada tabel meeting_documents.`);
      continue;
    }
    const actualDataType = (actual.DATA_TYPE || actual.data_type || '').toLowerCase();
    if (actualDataType !== expected.type) {
      diffs.push(
        `Ketidakcocokan tipe kolom '${colName}': diharapkan '${expected.type}', ditemukan '${actualDataType}'.`
      );
    }
    const actualNullable = (actual.IS_NULLABLE || actual.is_nullable || '').toUpperCase();
    if (actualNullable !== expected.nullable) {
      diffs.push(
        `Ketidakcocokan nullability kolom '${colName}': diharapkan '${expected.nullable}', ditemukan '${actualNullable}'.`
      );
    }
    if (expected.key && (actual.COLUMN_KEY || actual.column_key || '') !== expected.key) {
      diffs.push(
        `Ketidakcocokan key kolom '${colName}': diharapkan '${expected.key}', ditemukan '${actual.COLUMN_KEY || actual.column_key}'.`
      );
    }
  }

  // 2. Verify Unique Constraint on meeting_id
  const [uniqueRows] = await activePool.query(
    `SELECT tc.constraint_name, kcu.column_name
     FROM information_schema.table_constraints tc
     JOIN information_schema.key_column_usage kcu
       ON tc.constraint_schema = kcu.constraint_schema
       AND tc.table_name = kcu.table_name
       AND tc.constraint_name = kcu.constraint_name
     WHERE tc.table_schema = ?
       AND tc.table_name = 'meeting_documents'
       AND tc.constraint_type = 'UNIQUE'
       AND kcu.column_name = 'meeting_id'`,
    [targetDb]
  );
  if (uniqueRows.length === 0) {
    diffs.push("Constraint unik hilang: UNIQUE(meeting_id) tidak ditemukan pada tabel meeting_documents.");
  }

  // 3. Verify Foreign Keys
  const [fkRows] = await activePool.query(
    `SELECT column_name, referenced_table_name, referenced_column_name
     FROM information_schema.key_column_usage
     WHERE table_schema = ?
       AND table_name = 'meeting_documents'
       AND referenced_table_name IS NOT NULL`,
    [targetDb]
  );

  const fkWeeklyMeeting = fkRows.find(
    (f) =>
      (f.COLUMN_NAME || f.column_name) === 'meeting_id' &&
      (f.REFERENCED_TABLE_NAME || f.referenced_table_name) === 'weekly_meetings' &&
      (f.REFERENCED_COLUMN_NAME || f.referenced_column_name) === 'meeting_id'
  );
  if (!fkWeeklyMeeting) {
    diffs.push("Foreign Key hilang: meeting_id -> weekly_meetings(meeting_id) tidak ditemukan.");
  }

  const fkUser = fkRows.find(
    (f) =>
      (f.COLUMN_NAME || f.column_name) === 'user_id' &&
      (f.REFERENCED_TABLE_NAME || f.referenced_table_name) === 'users' &&
      (f.REFERENCED_COLUMN_NAME || f.referenced_column_name) === 'user_id'
  );
  if (!fkUser) {
    diffs.push("Foreign Key hilang: user_id -> users(user_id) tidak ditemukan.");
  }

  return {
    isValid: diffs.length === 0,
    diffs,
  };
}

/**
 * Validates master data prerequisites before any test users or DDL operations are executed.
 *
 * @param {import('mysql2/promise').Pool} activePool
 * @param {string} targetDb
 * @returns {Promise<{ isReady: boolean, errors: Array<string>, details: object }>}
 */
async function verifyMasterDataPrerequisites(activePool, targetDb) {
  const errors = [];
  const details = {};

  // 1. Verify roles (Admin: id 1, Staff: id 2)
  const [roleRows] = await activePool.query(
    'SELECT role_id, role_name FROM roles WHERE role_id IN (1, 2) ORDER BY role_id ASC'
  );
  details.roles = roleRows;

  const adminRole = roleRows.find((r) => r.role_id === 1 && r.role_name.toLowerCase() === 'admin');
  const staffRole = roleRows.find((r) => r.role_id === 2 && r.role_name.toLowerCase() === 'staff');
  const superAdminRole = roleRows.find((r) => r.role_id === 3 && r.role_name.toLowerCase().includes('super'));

  if (!superAdminRole) {
    errors.push("Prasyarat role 'Super Admin' (role_id = 3) tidak ditemukan pada tabel roles.");
  }
  if (!adminRole) {
    errors.push("Prasyarat role 'Admin' (role_id = 1) tidak ditemukan pada tabel roles.");
  }
  if (!staffRole) {
    errors.push("Prasyarat role 'Staff' (role_id = 2) tidak ditemukan pada tabel roles.");
  }

  // 2. Verify divisions (id 1: Tim Hutan dan Iklim, id 9: Knowledge Management)
  const [divRows] = await activePool.query(
    'SELECT division_id, division_name, section_id FROM divisions WHERE division_id IN (1, 9) ORDER BY division_id ASC'
  );
  details.divisions = divRows;

  const div1 = divRows.find((d) => d.division_id === 1);
  const div9 = divRows.find((d) => d.division_id === 9);

  if (!div1) {
    errors.push("Prasyarat divisi Program Section 1 (division_id = 1) tidak ditemukan pada tabel divisions.");
  } else if (!div1.section_id) {
    errors.push("Divisi ID 1 terdaftar tetapi tidak memiliki asosiasi section_id (wajib untuk modul Program).");
  }

  if (!div9) {
    errors.push("Prasyarat divisi non-program (division_id = 9) tidak ditemukan pada tabel divisions.");
  }

  // 3. Verify users table columns
  const [userCols] = await activePool.query(
    `SELECT column_name FROM information_schema.columns WHERE table_schema = ? AND table_name = 'users'`,
    [targetDb]
  );
  const userColSet = new Set(userCols.map((c) => c.COLUMN_NAME || c.column_name));
  const requiredUserCols = ['user_id', 'division_id', 'role_id', 'full_name', 'email', 'hashed_password', 'is_active'];

  for (const reqCol of requiredUserCols) {
    if (!userColSet.has(reqCol)) {
      errors.push(`Struktur tabel users tidak lengkap: kolom wajib '${reqCol}' tidak ditemukan.`);
    }
  }

  return {
    isReady: errors.length === 0,
    errors,
    details,
  };
}

/**
 * Inspects test identities against the database to detect missing accounts or identity conflicts.
 *
 * @param {import('mysql2/promise').Pool} activePool
 * @param {Array<object>} requiredIdentities
 * @returns {Promise<{ matchingUsers: Array<object>, missingUsers: Array<object>, conflicts: Array<string> }>}
 */
async function inspectTestAccounts(activePool, requiredIdentities) {
  const [existingUserRows] = await activePool.query(
    'SELECT user_id, email, full_name, role_id, division_id, is_active FROM users ORDER BY user_id ASC'
  );

  const matchingUsers = [];
  const missingUsers = [];
  const conflicts = [];

  for (const expected of requiredIdentities) {
    const userById = existingUserRows.find((u) => u.user_id === expected.userId);
    const userByEmail = existingUserRows.find((u) => u.email.toLowerCase() === expected.email.toLowerCase());

    if (!userById && !userByEmail) {
      // Clean missing user: safe to insert
      missingUsers.push(expected);
      continue;
    }

    if (userById && userByEmail && userById.user_id === userByEmail.user_id) {
      // User exists with both exact ID and email: check role and division compatibility
      if (userById.role_id !== expected.roleId || userById.division_id !== expected.divisionId) {
        conflicts.push(
          `[KONFLIK PERAN/DIVISI] User ID ${expected.userId} (${expected.email}) sudah ada, ` +
          `tetapi role_id (${userById.role_id} vs ${expected.roleId}) atau division_id (${userById.division_id} vs ${expected.divisionId}) tidak cocok.`
        );
      } else {
        matchingUsers.push(userById);
      }
      continue;
    }

    // ID exists with different email, or email exists with different ID
    if (userById && (!userByEmail || userById.email.toLowerCase() !== expected.email.toLowerCase())) {
      conflicts.push(
        `[KONFLIK ID] User ID ${expected.userId} sudah digunakan oleh email '${userById.email}', bukan '${expected.email}'.`
      );
    }
    if (userByEmail && (!userById || userByEmail.user_id !== expected.userId)) {
      conflicts.push(
        `[KONFLIK EMAIL] Email '${expected.email}' sudah digunakan oleh user_id ${userByEmail.user_id}, bukan ${expected.userId}.`
      );
    }
  }

  return {
    matchingUsers,
    missingUsers,
    conflicts,
  };
}

async function main() {
  const cliArgs = process.argv.slice(2);
  const { isExecutionMode, modeName } = parseCliArgs(cliArgs);

  console.log('===============================================================');
  console.log('MADANI INFOSPHERE — TEST DATABASE INITIALIZER & INSPECTOR');
  console.log(`STATUS OPERASI: ${modeName}`);
  console.log('===============================================================\n');

  // 1. Mandatory Preflight Safety Guard
  // Verifies NODE_ENV=test, env.db.name=madani_infosphere_test, and SELECT DATABASE()
  let guardResult;
  try {
    guardResult = await assertTestDatabaseIsolated(pool);
  } catch (err) {
    console.error(`\n[FATAL] Safety Guard gagal memverifikasi isolasi database: ${err.message}`);
    process.exit(1);
  }

  console.log(`[PASS] Terhubung secara aman ke target database: ${guardResult.activeDb}`);
  console.log(`[PASS] Upload directory test: ${guardResult.uploadDir}\n`);

  // 2. Fetch Existing Tables from MariaDB
  const [existingTableRows] = await pool.query(
    'SELECT table_name FROM information_schema.tables WHERE table_schema = ?',
    [REQUIRED_TEST_DB]
  );
  const existingTables = new Set(existingTableRows.map((r) => r.TABLE_NAME || r.table_name));
  console.log(`[INFO] Jumlah tabel yang sudah ada pada '${REQUIRED_TEST_DB}': ${existingTables.size}`);

  // 3. Inspect Master Data Prerequisites
  console.log('\n--- 1. Pengecekan Prasyarat Master Data (Preflight Check) ---');
  const masterCheck = await verifyMasterDataPrerequisites(pool, REQUIRED_TEST_DB);
  if (!masterCheck.isReady) {
    console.error('[FATAL] Prasyarat data master tidak terpenuhi:');
    masterCheck.errors.forEach((e) => console.error(`  * ${e}`));
    console.error('Proses inisialisasi dihentikan sebelum DDL atau DML dijalankan.');
    await pool.end();
    process.exit(1);
  }
  console.log('[PASS] Seluruh role wajib (Super Admin id 3, Admin id 1, Staff id 2) dan divisi wajib (id 1, id 9) tersedia dan valid.');

  // 4. Inspect schema.sql Statements (Fail-Closed Whitelist)
  if (!fs.existsSync(SCHEMA_FILE)) {
    console.error(`[FATAL] File skema tidak ditemukan: ${SCHEMA_FILE}`);
    await pool.end();
    process.exit(1);
  }

  console.log('\n--- 2. Analisis Skema (schema.sql) dengan Fail-Closed Parser ---');
  const rawSchemaContent = fs.readFileSync(SCHEMA_FILE, 'utf-8');
  const schemaStatements = parseSqlStatements(rawSchemaContent);

  const missingTables = [];
  const existingSchemaTables = [];
  const filteredUnsafeSchemaStmts = [];
  const disallowedUnknownStmts = [];

  for (const rawStmt of schemaStatements) {
    const classification = classifyStatement(rawStmt);

    if (classification.isUnsafe) {
      if (classification.type === 'UNKNOWN_DISALLOWED') {
        disallowedUnknownStmts.push(classification);
      } else {
        filteredUnsafeSchemaStmts.push(classification);
      }
      continue;
    }

    if (classification.type === 'CREATE_TABLE') {
      const tbl = classification.tableName;
      if (existingTables.has(tbl)) {
        existingSchemaTables.push(tbl);
      } else {
        missingTables.push({ tableName: tbl, stmt: rawStmt });
      }
    }
  }

  console.log(`- Perintah berbahaya/target-switch yang ditolak: ${filteredUnsafeSchemaStmts.length}`);
  filteredUnsafeSchemaStmts.forEach((s) => {
    console.log(`  * Ditolak (${s.type}): "${s.stmt.split('\n')[0]}..." (${s.reason})`);
  });

  if (disallowedUnknownStmts.length > 0) {
    console.error(`[FATAL] Terdapat ${disallowedUnknownStmts.length} pernyataan SQL asing di luar whitelist keselamatan:`);
    disallowedUnknownStmts.forEach((s) => console.error(`  * Ditolak: "${s.stmt.split('\n')[0]}..."`));
    console.error('Prinsip fail-closed: Proses dihentikan karena skema memuat pernyataan tak terverifikasi.');
    await pool.end();
    process.exit(1);
  }

  console.log(`- Tabel skema yang SUDAH ADA (${existingSchemaTables.length}): ${existingSchemaTables.join(', ')}`);
  if (missingTables.length > 0) {
    console.log(`- Tabel skema yang BELUM ADA (${missingTables.length}): ${missingTables.map((t) => t.tableName).join(', ')}`);
  } else {
    console.log('- Semua tabel dari schema.sql sudah ada di database test.');
  }

  // 5. Schema Drift Validation for Existing `meeting_documents`
  if (existingTables.has('meeting_documents')) {
    console.log('\n--- 3. Verifikasi Struktur Tabel Eksisting (meeting_documents) ---');
    const driftCheck = await verifyExistingMeetingDocumentsStructure(pool, REQUIRED_TEST_DB);
    if (!driftCheck.isValid) {
      console.error('[FATAL] Terdeteksi schema drift pada tabel meeting_documents yang sudah ada:');
      driftCheck.diffs.forEach((d) => console.error(`  * ${d}`));
      console.error('Proses inisialisasi dihentikan. Tabel tidak akan diubah secara otomatis.');
      await pool.end();
      process.exit(1);
    }
    console.log('[PASS] Tabel meeting_documents sudah ada dan strukturnya 100% kompatibel dengan spesifikasi.');
  }

  // 6. Inspect Test Accounts & Identity Conflicts
  console.log('\n--- 4. Pengecekan Akun Uji Khusus & Deteksi Konflik Identitas ---');
  const requiredTestIdentities = [
    { userId: 1, roleId: 1, divisionId: 9, email: 'superadmin@gmail.com', name: 'Admin Madani (Module 6 & 7)' },
    { userId: 2, roleId: 2, divisionId: 1, email: 'staff.doc@madani.example', name: 'Staff User (Module 7 Doc Test)' },
    { userId: 12, roleId: 2, divisionId: 1, email: 'staff.prog1@madani.example', name: 'Staff 1 (Module 6 & 7 Program)' },
    { userId: 20, roleId: 2, divisionId: 9, email: 'staff.kc@madani.example', name: 'Staff 2 (Module 6 KC)' },
  ];

  const accountAudit = await inspectTestAccounts(pool, requiredTestIdentities);

  console.log(`- Akun yang sudah cocok dan valid (${accountAudit.matchingUsers.length}):`);
  accountAudit.matchingUsers.forEach((u) => {
    console.log(`  * ID ${u.user_id}: ${u.full_name} (${u.email}) [Role: ${u.role_id}, Divisi: ${u.division_id}]`);
  });

  if (accountAudit.conflicts.length > 0) {
    console.error('\n[FATAL] Terdeteksi benturan identitas akun pada database test:');
    accountAudit.conflicts.forEach((c) => console.error(`  * ${c}`));
    console.error('Proses inisialisasi dihentikan untuk mencegah modifikasi pada akun yang salah.');
    await pool.end();
    process.exit(1);
  }

  if (accountAudit.missingUsers.length > 0) {
    console.log(`\n- Akun uji yang belum ada (${accountAudit.missingUsers.length}):`);
    accountAudit.missingUsers.forEach((m) => {
      console.log(`  * Perlu dibuat: ID ${m.userId} (${m.name}) -> Role: ${m.roleId}, Divisi: ${m.divisionId}`);
    });
  } else {
    console.log('[PASS] Seluruh akun uji yang dibutuhkan test suite telah tersedia lengkap.');
  }

  // 7. Action Execution or Dry-Run Exit
  if (!isExecutionMode) {
    console.log('\n===============================================================');
    console.log('[DRY-RUN] PEMERIKSAAN SELESAI — TIDAK ADA DATA ATAU SKEMA YANG DIUBAH');
    console.log('===============================================================');
    console.log('Rencana tindakan jika mode eksekusi (--apply) diaktifkan nantinya:');
    if (missingTables.length > 0) {
      console.log(` 1. [DDL] Menerapkan CREATE TABLE untuk tabel yang belum ada: ${missingTables.map((t) => t.tableName).join(', ')}`);
    } else {
      console.log(' 1. [DDL] Tidak ada tabel skema baru yang perlu dibuat.');
    }
    if (accountAudit.missingUsers.length > 0) {
      console.log(
        ` 2. [DML Transaksional] Menyisipkan ${accountAudit.missingUsers.length} akun uji di dalam database transaction.`
      );
    } else {
      console.log(' 2. [DML] Seluruh akun uji sudah lengkap.');
    }
    console.log('\nPeringatan: Mode dry-run ini HANYA melakukan inspeksi read-only.');
    console.log('Tidak ada perubahan yang diterapkan pada database saat ini.');
    console.log('Untuk mengeksekusi inisialisasi saat diinstruksikan, gunakan:');
    console.log('  node backend/scripts/init-test-db.js --apply\n');
    await pool.end();
    return;
  }

  // ---------------------------------------------------------------------------
  // Execution Mode (--apply / --execute)
  // Only reached when explicitly invoked with flag
  // ---------------------------------------------------------------------------
  console.log('\n--- Menjalankan Migrasi Database Test (--apply) ---');

  // Step A: DDL Creation for Missing Tables
  // Note: DDL in MySQL/MariaDB triggers implicit commit and cannot be rolled back via transaction.
  if (missingTables.length > 0) {
    console.log(`[APPLY] Menjalankan DDL untuk ${missingTables.length} tabel baru...`);
    await pool.query('SET FOREIGN_KEY_CHECKS = 0');
    try {
      for (const item of missingTables) {
        console.log(`  * Mengeksekusi CREATE TABLE: ${item.tableName}`);
        await pool.query(item.stmt);
      }
    } finally {
      await pool.query('SET FOREIGN_KEY_CHECKS = 1');
    }
    console.log('[APPLY] Tahap DDL berhasil diselesaikan.');
  }

  // Step B: Transactional DML Insertion for Missing Test Users
  if (accountAudit.missingUsers.length > 0) {
    console.log(`[APPLY] Memulai transaksi penyisipan ${accountAudit.missingUsers.length} akun uji...`);
    const defaultPassword = 'TestPassword123!';
    const hashedPassword = await bcrypt.hash(defaultPassword, env.bcryptCost);

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      for (const user of accountAudit.missingUsers) {
        await connection.query(
          `INSERT INTO users (user_id, division_id, role_id, full_name, email, hashed_password, is_active)
           VALUES (?, ?, ?, ?, ?, ?, 1)`,
          [user.userId, user.divisionId, user.roleId, user.name, user.email, hashedPassword]
        );
        console.log(`  * [TX INSERT] Berhasil menyisipkan akun uji ID ${user.userId} (${user.email})`);
      }

      await connection.commit();
      console.log('[APPLY] Transaksi DML berhasil di-commit.');
    } catch (txErr) {
      await connection.rollback();
      const rollbackMsg =
        `[TRANSACTION_ROLLBACK] Penyisipan akun uji gagal dan seluruh perubahan DML telah di-rollback!\n` +
        `  Pesan kesalahan: ${txErr.message}\n` +
        `  Status: Tabel DDL yang telah dibuat pada Step A tetap ada, tetapi data pengguna dikembalikan ke kondisi awal.`;
      console.error(rollbackMsg);
      connection.release();
      await pool.end();
      process.exit(1);
    } finally {
      connection.release();
    }
  }

  console.log('\n===============================================================');
  console.log('[SUCCESS] INISIALISASI DATABASE TEST BERHASIL DISELESAIKAN');
  console.log('===============================================================\n');
  await pool.end();
}

if (require.main === module) {
  main().catch((err) => {
    console.error('\n[FATAL] Inisialisasi dibatalkan karena kesalahan:', err.message);
    process.exit(1);
  });
}

module.exports = {
  parseCliArgs,
  parseSqlStatements,
  classifyStatement,
  verifyExistingMeetingDocumentsStructure,
  verifyMasterDataPrerequisites,
  inspectTestAccounts,
};
