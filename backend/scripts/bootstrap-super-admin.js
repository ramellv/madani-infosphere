'use strict';

/**
 * scripts/bootstrap-super-admin.js
 * Safe Operator CLI for Super Admin Account Bootstrap / Promotion (Tahap 1 — Sub-Tahap 1B).
 *
 * Security & Safety Guarantees:
 * - Default mode is strictly READ-ONLY (--dry-run).
 * - Database mutation ONLY occurs when explicit '--apply' flag is passed.
 * - Rejects unknown, ambiguous, or conflicting CLI flags (fail-closed) before opening DB pool,
 *   and redacts sensitive argument values in error messages.
 * - Strictly targets 'superadmin@gmail.com' only; never auto-creates a missing user.
 * - Never selects, logs, prints, or modifies passwords, password hashes, tokens, or secrets.
 * - Never modifies full_name, email, division_id, or is_active.
 * - Validates role table prerequisites from Sub-Tahap 1A (1='Admin', 2='Staff', 3='Super Admin').
 * - Uses an InnoDB transaction with row-level locking (FOR UPDATE) and post-update invariant
 *   verification in '--apply' mode, rolling back on any validation or execution anomaly.
 * - Performs DML/DQL only (zero DDL statements, as DDL causes implicit commits in MySQL/MariaDB).
 *
 * Usage:
 *   Dry-run inspection (default):
 *     node backend/scripts/bootstrap-super-admin.js
 *     node backend/scripts/bootstrap-super-admin.js --dry-run
 *   Explicit promotion execution (operator-only after review):
 *     node backend/scripts/bootstrap-super-admin.js --apply
 */

const TARGET_BOOTSTRAP_EMAIL = 'superadmin@gmail.com';

const EXPECTED_ROLES = Object.freeze({
  ADMIN: Object.freeze({ id: 1, name: 'Admin' }),
  STAFF: Object.freeze({ id: 2, name: 'Staff' }),
  SUPER_ADMIN: Object.freeze({ id: 3, name: 'Super Admin' }),
});

const SENSITIVE_FLAG_PATTERN = /^--(password|pass|pwd|token|secret|hash|key)(?:=|$)/i;

/**
 * Redacts values of potentially sensitive CLI arguments so secrets are never echoed to logs.
 *
 * @param {Array<string>} argv
 * @returns {Array<string>}
 */
function sanitizeArgvForLog(argv) {
  if (!Array.isArray(argv)) return [];
  const sanitized = [];
  let redactNext = false;

  for (const rawArg of argv) {
    const arg = String(rawArg);
    if (redactNext) {
      sanitized.push('[REDACTED]');
      redactNext = false;
      continue;
    }

    if (SENSITIVE_FLAG_PATTERN.test(arg)) {
      if (arg.includes('=')) {
        const eqIdx = arg.indexOf('=');
        sanitized.push(`${arg.slice(0, eqIdx + 1)}[REDACTED]`);
      } else {
        sanitized.push(arg);
        redactNext = true;
      }
      continue;
    }

    sanitized.push(arg);
  }

  return sanitized;
}

/**
 * Custom error class for CLI argument validation failures.
 */
class BootstrapCliError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BootstrapCliError';
    this.code = code;
  }
}

/**
 * Strictly validates CLI arguments (fail-closed).
 * - Default (no flags) -> dry-run mode (isApplyMode: false).
 * - '--dry-run'        -> dry-run mode (isApplyMode: false).
 * - '--apply'          -> execution mode (isApplyMode: true).
 * - Optional '--email superadmin@gmail.com' -> allowed only if matching TARGET_BOOTSTRAP_EMAIL.
 * - Rejects conflicting flags ('--dry-run' + '--apply'), duplicate flags, or any unknown argument.
 *
 * @param {Array<string>} argv - Process arguments slice (process.argv.slice(2)).
 * @returns {{ mode: 'dry-run' | 'apply', isApplyMode: boolean, modeLabel: string, targetEmail: string }}
 */
function parseCliArgs(argv) {
  if (!Array.isArray(argv)) {
    throw new BootstrapCliError('CLI_INVALID_ARGS', 'Daftar argumen CLI tidak valid.');
  }

  let sawDryRun = false;
  let sawApply = false;
  let sawEmail = false;
  let emailValue = TARGET_BOOTSTRAP_EMAIL;
  const unknownArgs = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i]);

    if (arg === '--dry-run') {
      if (sawDryRun) {
        throw new BootstrapCliError('CLI_DUPLICATE_FLAG', 'Flag "--dry-run" diberikan lebih dari satu kali.');
      }
      sawDryRun = true;
      continue;
    }

    if (arg === '--apply') {
      if (sawApply) {
        throw new BootstrapCliError('CLI_DUPLICATE_FLAG', 'Flag "--apply" diberikan lebih dari satu kali.');
      }
      sawApply = true;
      continue;
    }

    if (arg === '--email') {
      if (sawEmail) {
        throw new BootstrapCliError('CLI_DUPLICATE_FLAG', 'Flag "--email" diberikan lebih dari satu kali.');
      }
      const nextVal = argv[i + 1];
      if (nextVal === undefined || String(nextVal).startsWith('--')) {
        throw new BootstrapCliError('CLI_MISSING_EMAIL_VALUE', 'Flag "--email" membutuhkan nilai alamat email.');
      }
      sawEmail = true;
      emailValue = String(nextVal);
      i += 1;
      continue;
    }

    if (arg.startsWith('--email=')) {
      if (sawEmail) {
        throw new BootstrapCliError('CLI_DUPLICATE_FLAG', 'Flag "--email" diberikan lebih dari satu kali.');
      }
      sawEmail = true;
      emailValue = arg.slice('--email='.length);
      continue;
    }

    // Any other flag or positional argument is rejected (redacting next token if sensitive flag)
    if (SENSITIVE_FLAG_PATTERN.test(arg) && !arg.includes('=') && i + 1 < argv.length) {
      unknownArgs.push(`${arg} [REDACTED]`);
      i += 1;
    } else if (SENSITIVE_FLAG_PATTERN.test(arg) && arg.includes('=')) {
      const eqIdx = arg.indexOf('=');
      unknownArgs.push(`${arg.slice(0, eqIdx + 1)}[REDACTED]`);
    } else {
      unknownArgs.push(arg);
    }
  }

  if (unknownArgs.length > 0) {
    const safeArgString = sanitizeArgvForLog(argv).join(' ');
    throw new BootstrapCliError(
      'CLI_UNKNOWN_ARGS',
      `Argumen CLI tidak dikenal atau tidak diizinkan: ${unknownArgs.map((a) => `"${a}"`).join(', ')} (input: "${safeArgString}").\n` +
      '  Penggunaan yang diizinkan:\n' +
      '    - node backend/scripts/bootstrap-super-admin.js            (Default: pemeriksaan --dry-run)\n' +
      '    - node backend/scripts/bootstrap-super-admin.js --dry-run  (Pemeriksaan read-only eksplisit)\n' +
      '    - node backend/scripts/bootstrap-super-admin.js --apply    (Eksekusi promosi Super Admin)'
    );
  }

  if (sawDryRun && sawApply) {
    throw new BootstrapCliError(
      'CLI_CONFLICTING_FLAGS',
      'Flag "--dry-run" dan "--apply" tidak boleh digunakan secara bersamaan.'
    );
  }

  const normalizedEmail = emailValue.trim().toLowerCase();
  if (normalizedEmail !== TARGET_BOOTSTRAP_EMAIL) {
    throw new BootstrapCliError(
      'TARGET_EMAIL_NOT_ALLOWED',
      `Akun target "${normalizedEmail || '(kosong)'}" ditolak. Skrip bootstrap ini dikunci khusus untuk "${TARGET_BOOTSTRAP_EMAIL}".`
    );
  }

  const isApplyMode = sawApply === true;
  return {
    mode: isApplyMode ? 'apply' : 'dry-run',
    isApplyMode,
    modeLabel: isApplyMode ? 'EXECUTION (--apply)' : 'INSPECTION ONLY (--dry-run)',
    targetEmail: TARGET_BOOTSTRAP_EMAIL,
  };
}

/**
 * Pure validation function evaluating roles table prerequisites and target account eligibility.
 * Never inspects or returns password hashes or secrets.
 *
 * @param {object} params
 * @param {Array<object>} params.roleRows - Rows from `roles` table.
 * @param {Array<object>} params.userRows - Rows from `users` LEFT JOIN `roles`, `divisions`.
 * @param {string} params.targetEmail - Expected target email ('superadmin@gmail.com').
 * @returns {{
 *   isValid: boolean,
 *   status: string,
 *   requiresUpdate: boolean,
 *   errorCode?: string,
 *   message: string,
 *   userSummary?: object
 * }}
 */
function evaluateBootstrapState({ roleRows, userRows, targetEmail }) {
  if (targetEmail !== TARGET_BOOTSTRAP_EMAIL) {
    return {
      isValid: false,
      status: 'FAILED_VALIDATION',
      requiresUpdate: false,
      errorCode: 'TARGET_EMAIL_NOT_ALLOWED',
      message: `Target email tidak valid. Hanya "${TARGET_BOOTSTRAP_EMAIL}" yang diizinkan.`,
    };
  }

  const roles = Array.isArray(roleRows) ? roleRows : [];
  const users = Array.isArray(userRows) ? userRows : [];

  // 1. Verify existing compatibility roles: Admin (role_id = 1) and Staff (role_id = 2)
  const adminRolesById = roles.filter((r) => Number(r.role_id) === EXPECTED_ROLES.ADMIN.id);
  const staffRolesById = roles.filter((r) => Number(r.role_id) === EXPECTED_ROLES.STAFF.id);

  if (adminRolesById.length !== 1 || String(adminRolesById[0].role_name) !== EXPECTED_ROLES.ADMIN.name) {
    return {
      isValid: false,
      status: 'FAILED_VALIDATION',
      requiresUpdate: false,
      errorCode: 'ROLE_ADMIN_INCONSISTENT',
      message:
        `Kompatibilitas role dasar tidak terpenuhi: role_id = ${EXPECTED_ROLES.ADMIN.id} harus bernama ` +
        `"${EXPECTED_ROLES.ADMIN.name}". Proses dihentikan.`,
    };
  }

  if (staffRolesById.length !== 1 || String(staffRolesById[0].role_name) !== EXPECTED_ROLES.STAFF.name) {
    return {
      isValid: false,
      status: 'FAILED_VALIDATION',
      requiresUpdate: false,
      errorCode: 'ROLE_STAFF_INCONSISTENT',
      message:
        `Kompatibilitas role dasar tidak terpenuhi: role_id = ${EXPECTED_ROLES.STAFF.id} harus bernama ` +
        `"${EXPECTED_ROLES.STAFF.name}". Proses dihentikan.`,
    };
  }

  // 2. Verify role_id = 3 ('Super Admin') prerequisite & detect role conflicts
  const role3Rows = roles.filter((r) => Number(r.role_id) === EXPECTED_ROLES.SUPER_ADMIN.id);
  const superAdminNamedRows = roles.filter(
    (r) => String(r.role_name || '').trim().toLowerCase() === EXPECTED_ROLES.SUPER_ADMIN.name.toLowerCase()
  );

  if (role3Rows.length === 0 && superAdminNamedRows.length === 0) {
    return {
      isValid: false,
      status: 'FAILED_VALIDATION',
      requiresUpdate: false,
      errorCode: 'SUPER_ADMIN_ROLE_MISSING',
      message:
        'Role "Super Admin" (role_id = 3) belum tersedia pada tabel roles. ' +
        'Prasyarat Sub-Tahap 1A harus dipenuhi terlebih dahulu dengan menjalankan migrasi ' +
        '"backend/migrations/20261029_001_tahap1_roles_and_session_activity.sql" sebelum bootstrap dijalankan.',
    };
  }

  if (role3Rows.length === 1) {
    const actualRole3Name = String(role3Rows[0].role_name || '');
    if (actualRole3Name.trim().toLowerCase() !== EXPECTED_ROLES.SUPER_ADMIN.name.toLowerCase()) {
      return {
        isValid: false,
        status: 'FAILED_VALIDATION',
        requiresUpdate: false,
        errorCode: 'ROLE_ID_3_CONFLICT',
        message:
          `Benturan role terdeteksi: role_id = 3 sedang digunakan oleh role "${actualRole3Name}", ` +
          `bukan "${EXPECTED_ROLES.SUPER_ADMIN.name}". Proses dihentikan demi keamanan hak akses.`,
      };
    }

    if (actualRole3Name !== EXPECTED_ROLES.SUPER_ADMIN.name) {
      return {
        isValid: false,
        status: 'FAILED_VALIDATION',
        requiresUpdate: false,
        errorCode: 'SUPER_ADMIN_NAME_AMBIGUOUS',
        message:
          `Penulisan nama role pada role_id = 3 bersifat ambigu ("${actualRole3Name}"), ` +
          `diharapkan persis "${EXPECTED_ROLES.SUPER_ADMIN.name}". Proses dihentikan.`,
      };
    }
  }

  if (
    role3Rows.length !== 1 ||
    superAdminNamedRows.length !== 1 ||
    Number(superAdminNamedRows[0].role_id) !== EXPECTED_ROLES.SUPER_ADMIN.id
  ) {
    return {
      isValid: false,
      status: 'FAILED_VALIDATION',
      requiresUpdate: false,
      errorCode: 'SUPER_ADMIN_ROLE_AMBIGUOUS',
      message:
        'Terdeteksi kondisi ambigu atau konflik pada tabel roles: nama role "Super Admin" ' +
        'terdaftar pada ID selain 3 atau terduplikasi. Proses dihentikan.',
    };
  }

  // 3. Verify target user ('superadmin@gmail.com') existence, uniqueness, and clean references
  if (users.length === 0) {
    return {
      isValid: false,
      status: 'FAILED_VALIDATION',
      requiresUpdate: false,
      errorCode: 'TARGET_USER_NOT_FOUND',
      message:
        `Akun target "${TARGET_BOOTSTRAP_EMAIL}" tidak ditemukan di tabel users. ` +
        'Skrip bootstrap tidak membuat akun baru secara otomatis.',
    };
  }

  if (users.length > 1) {
    return {
      isValid: false,
      status: 'FAILED_VALIDATION',
      requiresUpdate: false,
      errorCode: 'TARGET_USER_DUPLICATE',
      message:
        `Kondisi ambigu: ditemukan ${users.length} akun dengan email "${TARGET_BOOTSTRAP_EMAIL}". ` +
        'Email target wajib hanya memiliki satu akun. Proses dihentikan.',
    };
  }

  const targetUser = users[0];
  const rawEmail = String(targetUser.email || '');

  if (rawEmail !== rawEmail.trim() || rawEmail.toLowerCase() !== TARGET_BOOTSTRAP_EMAIL) {
    return {
      isValid: false,
      status: 'FAILED_VALIDATION',
      requiresUpdate: false,
      errorCode: 'TARGET_EMAIL_AMBIGUOUS',
      message:
        'Alamat email pada baris akun target tidak cocok secara kanonik atau mengandung spasi ambigu. Proses dihentikan.',
    };
  }

  const userId = Number(targetUser.user_id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return {
      isValid: false,
      status: 'FAILED_VALIDATION',
      requiresUpdate: false,
      errorCode: 'TARGET_USER_ID_INVALID',
      message: 'ID pengguna pada akun target tidak valid. Proses dihentikan.',
    };
  }

  // Check foreign key / join integrity for division and current role
  if (
    targetUser.division_id === null ||
    targetUser.division_id === undefined ||
    !targetUser.division_name
  ) {
    return {
      isValid: false,
      status: 'FAILED_VALIDATION',
      requiresUpdate: false,
      errorCode: 'TARGET_DIVISION_CONFLICT',
      message:
        `Konflik divisi pada akun target (user_id = ${userId}): referensi division_id ` +
        `(${targetUser.division_id}) tidak valid pada tabel divisions. Proses dihentikan.`,
    };
  }

  if (
    targetUser.role_id === null ||
    targetUser.role_id === undefined ||
    !targetUser.role_name
  ) {
    return {
      isValid: false,
      status: 'FAILED_VALIDATION',
      requiresUpdate: false,
      errorCode: 'TARGET_ROLE_CONFLICT',
      message:
        `Konflik role pada akun target (user_id = ${userId}): referensi role_id ` +
        `(${targetUser.role_id}) tidak valid pada tabel roles. Proses dihentikan.`,
    };
  }

  // Script is forbidden from modifying is_active; an inactive target account is treated as ambiguous
  if (Number(targetUser.is_active) !== 1) {
    return {
      isValid: false,
      status: 'FAILED_VALIDATION',
      requiresUpdate: false,
      errorCode: 'TARGET_USER_INACTIVE',
      message:
        `Akun target "${TARGET_BOOTSTRAP_EMAIL}" (user_id = ${userId}) sedang berstatus tidak aktif (is_active = 0). ` +
        'Skrip ini tidak mengubah status aktif akun; verifikasi status akun terlebih dahulu.',
    };
  }

  const safeUserSummary = {
    user_id: userId,
    email: rawEmail,
    full_name: String(targetUser.full_name || ''),
    division_id: Number(targetUser.division_id),
    division_name: String(targetUser.division_name),
    role_id: Number(targetUser.role_id),
    role_name: String(targetUser.role_name),
    is_active: Number(targetUser.is_active) === 1,
  };

  // 4. Already Super Admin -> Safe No-Op
  if (
    safeUserSummary.role_id === EXPECTED_ROLES.SUPER_ADMIN.id &&
    safeUserSummary.role_name === EXPECTED_ROLES.SUPER_ADMIN.name
  ) {
    return {
      isValid: true,
      status: 'NO_OP_ALREADY_SUPER_ADMIN',
      requiresUpdate: false,
      message: `Akun "${TARGET_BOOTSTRAP_EMAIL}" (user_id = ${userId}) sudah memiliki role Super Admin (role_id = 3). Tidak diperlukan perubahan.`,
      userSummary: safeUserSummary,
    };
  }

  // 5. Eligible promotion: must currently be Admin (role_id = 1, role_name = 'Admin')
  if (
    safeUserSummary.role_id === EXPECTED_ROLES.ADMIN.id &&
    safeUserSummary.role_name === EXPECTED_ROLES.ADMIN.name
  ) {
    return {
      isValid: true,
      status: 'READY_TO_PROMOTE',
      requiresUpdate: true,
      message:
        `Akun "${TARGET_BOOTSTRAP_EMAIL}" (user_id = ${userId}) terverifikasi valid untuk dipromosikan ` +
        'dari Admin (role_id = 1) menjadi Super Admin (role_id = 3) tanpa mengubah password, profil, divisi, atau status aktif.',
      userSummary: safeUserSummary,
    };
  }

  // Any other current role (e.g., Staff role_id = 2) is ambiguous for bootstrap promotion
  return {
    isValid: false,
    status: 'FAILED_VALIDATION',
    requiresUpdate: false,
    errorCode: 'TARGET_SOURCE_ROLE_AMBIGUOUS',
    message:
      `Kondisi role ambigu pada akun "${TARGET_BOOTSTRAP_EMAIL}" (user_id = ${userId}): ` +
      `saat ini terdaftar sebagai "${safeUserSummary.role_name}" (role_id = ${safeUserSummary.role_id}), ` +
      'bukan Admin (role_id = 1) maupun Super Admin (role_id = 3). Proses dihentikan.',
    userSummary: safeUserSummary,
  };
}

/**
 * Fetches roles and target user rows (never selecting hashed_password).
 * Applies row-level FOR UPDATE locks when lockRows is true (inside a transaction).
 *
 * @param {object} connection
 * @param {string} targetEmail
 * @param {boolean} lockRows
 * @returns {Promise<{ roleRows: Array<object>, userRows: Array<object> }>}
 */
async function fetchBootstrapInspectionData(connection, targetEmail, lockRows) {
  const lockClause = lockRows ? ' FOR UPDATE' : '';

  const rolesQuery =
    `SELECT role_id, role_name
     FROM roles
     WHERE role_id IN (1, 2, 3)
        OR LOWER(TRIM(role_name)) = 'super admin'
     ORDER BY role_id ASC` + lockClause;

  const [roleRows] = await connection.query(rolesQuery);

  if (lockRows) {
    // Lock only the indexed target row in `users` (avoids full-table scan lock and outer-join locking)
    await connection.query(
      'SELECT user_id FROM users WHERE email = ? FOR UPDATE',
      [targetEmail]
    );
  }

  const baseUserSelect = `SELECT
       u.user_id,
       u.division_id,
       u.role_id,
       u.full_name,
       u.email,
       u.is_active,
       r.role_name,
       d.division_name
     FROM users u
     LEFT JOIN roles r ON u.role_id = r.role_id
     LEFT JOIN divisions d ON u.division_id = d.division_id`;

  let [userRows] = await connection.query(
    `${baseUserSelect}
     WHERE u.email = ?`,
    [targetEmail]
  );

  // Diagnostic fallback if exact indexed lookup returned 0 rows (detects leading/trailing whitespace anomalies)
  if (!Array.isArray(userRows) || userRows.length === 0) {
    [userRows] = await connection.query(
      `${baseUserSelect}
       WHERE LOWER(TRIM(u.email)) = ?`,
      [targetEmail]
    );
  }

  return { roleRows, userRows };
}

/**
 * Executes the Super Admin bootstrap workflow (either read-only dry-run or transactional --apply).
 *
 * @param {object} cliOptions - Output from parseCliArgs().
 * @param {object} [injectedPool] - Optional mysql2 pool (lazy-loads ../src/db/pool if omitted).
 * @param {object} [logger] - Optional logger interface (defaults to console).
 * @returns {Promise<{ exitCode: number, status: string, mutated: boolean, errorCode?: string }>}
 */
async function runBootstrap(cliOptions, injectedPool = null, logger = console) {
  const ownsPool = !injectedPool;
  const activePool = injectedPool || require('../src/db/pool');
  let connection = null;

  try {
    logger.log('===============================================================');
    logger.log('MADANI INFOSPHERE — SUPER ADMIN BOOTSTRAP CLI');
    logger.log(`MODE OPERASI : ${cliOptions.modeLabel}`);
    logger.log(`AKUN TARGET  : ${cliOptions.targetEmail}`);
    logger.log('===============================================================\n');

    connection = await activePool.getConnection();

    const [dbRows] = await connection.query('SELECT DATABASE() AS active_db');
    const activeDb = dbRows && dbRows[0] ? dbRows[0].active_db : '(unknown)';
    logger.log(`[INFO] Database aktif pada koneksi: ${activeDb}`);

    // -------------------------------------------------------------------------
    // PATH A: DEFAULT / --dry-run (100% Read-Only Inspection)
    // -------------------------------------------------------------------------
    if (!cliOptions.isApplyMode) {
      const { roleRows, userRows } = await fetchBootstrapInspectionData(
        connection,
        cliOptions.targetEmail,
        false
      );

      const evaluation = evaluateBootstrapState({
        roleRows,
        userRows,
        targetEmail: cliOptions.targetEmail,
      });

      if (evaluation.userSummary) {
        const u = evaluation.userSummary;
        logger.log(
          `[INFO] Ringkasan akun ditemukan: user_id=${u.user_id}, nama="${u.full_name}", ` +
          `divisi="${u.division_name}" (id=${u.division_id}), role="${u.role_name}" (id=${u.role_id}), aktif=${u.is_active}`
        );
      }

      if (!evaluation.isValid) {
        logger.error(`\n[GAGAL VALIDASI - ${evaluation.errorCode}] ${evaluation.message}`);
        logger.log('[DRY-RUN] Tidak ada perubahan yang dilakukan pada database.');
        return {
          exitCode: 1,
          status: evaluation.status,
          mutated: false,
          errorCode: evaluation.errorCode,
        };
      }

      if (evaluation.status === 'NO_OP_ALREADY_SUPER_ADMIN') {
        logger.log(`\n[NO-OP] ${evaluation.message}`);
        logger.log('[DRY-RUN] Selesai — tidak ada perubahan yang diperlukan maupun dilakukan.');
        return {
          exitCode: 0,
          status: evaluation.status,
          mutated: false,
        };
      }

      logger.log(`\n[SIAP PROMOSI] ${evaluation.message}`);
      logger.log(
        '[DRY-RUN] Mode default aktif — TIDAK ADA perubahan yang ditulis ke database.\n' +
        '          Setelah peninjauan selesai, operator berwenang dapat menjalankan:\n' +
        '          node backend/scripts/bootstrap-super-admin.js --apply'
      );
      return {
        exitCode: 0,
        status: 'DRY_RUN_READY',
        mutated: false,
      };
    }

    // -------------------------------------------------------------------------
    // PATH B: EXPLICIT --apply (Transactional DML with FOR UPDATE Row Locking)
    // -------------------------------------------------------------------------
    await connection.beginTransaction();
    let transactionOpen = true;

    try {
      const { roleRows, userRows } = await fetchBootstrapInspectionData(
        connection,
        cliOptions.targetEmail,
        true
      );

      const evaluation = evaluateBootstrapState({
        roleRows,
        userRows,
        targetEmail: cliOptions.targetEmail,
      });

      if (!evaluation.isValid) {
        await connection.rollback();
        transactionOpen = false;
        logger.error(`\n[ROLLBACK - ${evaluation.errorCode}] ${evaluation.message}`);
        logger.error('[APPLY DIBATALKAN] Transaksi di-rollback. Tidak ada perubahan pada database.');
        return {
          exitCode: 1,
          status: evaluation.status,
          mutated: false,
          errorCode: evaluation.errorCode,
        };
      }

      if (evaluation.status === 'NO_OP_ALREADY_SUPER_ADMIN') {
        await connection.rollback();
        transactionOpen = false;
        logger.log(`\n[NO-OP] ${evaluation.message}`);
        logger.log('[APPLY SELESAI] Tidak ada perubahan yang ditulis ke database.');
        return {
          exitCode: 0,
          status: evaluation.status,
          mutated: false,
        };
      }

      const target = evaluation.userSummary;

      // Strictly update ONLY role_id = 3 on the locked row; never touch password, profile, division, or status
      const [updateResult] = await connection.query(
        `UPDATE users
         SET role_id = ?
         WHERE user_id = ?
           AND email = ?
           AND role_id = ?
           AND is_active = 1`,
        [
          EXPECTED_ROLES.SUPER_ADMIN.id,
          target.user_id,
          target.email,
          EXPECTED_ROLES.ADMIN.id,
        ]
      );

      if (!updateResult || updateResult.affectedRows !== 1) {
        throw new Error(
          `Jumlah baris yang terpengaruh tidak sesuai (diharapkan 1, aktual ${updateResult ? updateResult.affectedRows : 0
          }).`
        );
      }

      // Post-update invariant check inside transaction before commit
      const [verifyRows] = await connection.query(
        `SELECT user_id, division_id, role_id, full_name, email, is_active
         FROM users
         WHERE user_id = ?`,
        [target.user_id]
      );

      const updatedUser = verifyRows && verifyRows[0] ? verifyRows[0] : null;
      const invariantsHold =
        updatedUser &&
        Number(updatedUser.role_id) === EXPECTED_ROLES.SUPER_ADMIN.id &&
        Number(updatedUser.division_id) === target.division_id &&
        String(updatedUser.full_name) === target.full_name &&
        String(updatedUser.email) === target.email &&
        (Number(updatedUser.is_active) === 1) === target.is_active;

      if (!invariantsHold) {
        throw new Error('Verifikasi invariansi pasca-update gagal (profil/divisi/status berubah di luar ekspektasi).');
      }

      await connection.commit();
      transactionOpen = false;

      logger.log(
        `\n[SUCCESS] Akun "${target.email}" (user_id = ${target.user_id}) berhasil dipromosikan ` +
        'menjadi Super Admin (role_id = 3).'
      );
      logger.log(
        '[VERIFIED] Kata sandi, nama lengkap, divisi, dan status aktif akun dipertahankan tanpa perubahan.'
      );

      return {
        exitCode: 0,
        status: 'PROMOTED',
        mutated: true,
      };
    } catch (txErr) {
      if (transactionOpen) {
        try {
          await connection.rollback();
        } catch (rbErr) {
          logger.error('[ROLLBACK_ERROR] Gagal melakukan rollback transaksi:', rbErr.message);
        }
      }
      logger.error(
        '\n[TRANSACTION_ROLLBACK] Promosi Super Admin dibatalkan dan seluruh perubahan transaksi telah di-rollback:',
        txErr.message
      );
      return {
        exitCode: 1,
        status: 'ROLLED_BACK',
        mutated: false,
        errorCode: 'TRANSACTION_FAILED',
      };
    }
  } catch (err) {
    logger.error('\n[FATAL] Kesalahan saat menjalankan bootstrap Super Admin:', err.message);
    return {
      exitCode: 1,
      status: 'FATAL_ERROR',
      mutated: false,
      errorCode: 'RUNTIME_ERROR',
    };
  } finally {
    if (connection) {
      try {
        connection.release();
      } catch (_releaseErr) {
        // Ignore release error during shutdown
      }
    }
    if (ownsPool && activePool) {
      try {
        await activePool.end();
      } catch (_endErr) {
        // Ignore pool close error during shutdown
      }
    }
  }
}

async function main() {
  let cliOptions;
  try {
    cliOptions = parseCliArgs(process.argv.slice(2));
  } catch (cliErr) {
    console.error(`[CLI_ERROR] ${cliErr.message}`);
    process.exitCode = 1;
    return;
  }

  const result = await runBootstrap(cliOptions);
  process.exitCode = result.exitCode;
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[FATAL] Kesalahan tak terduga pada proses utama:', err.message);
    process.exitCode = 1;
  });
}

module.exports = {
  TARGET_BOOTSTRAP_EMAIL,
  EXPECTED_ROLES,
  BootstrapCliError,
  sanitizeArgvForLog,
  parseCliArgs,
  evaluateBootstrapState,
  fetchBootstrapInspectionData,
  runBootstrap,
};
