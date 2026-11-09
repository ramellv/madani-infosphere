'use strict';

/**
 * scripts/create-admin.js
 * New Admin account creation script (PRD §4.7 / AC-1.17 — Hardened in Tahap 1 Sub-Tahap 1B).
 *
 * Security Rules:
 * - Strictly creates NEW Admin accounts only (hard-locked to role_id = 1 / 'Admin').
 * - NEVER grants Super Admin (role_id = 3) privileges.
 * - NEVER overwrites password, active status, role, or profile of an existing registered email.
 * - Rejects duplicate emails, reserved bootstrap email ('superadmin@gmail.com'), and unknown CLI flags.
 * - Never prints passwords, password hashes, tokens, or secrets in logs or error messages.
 *
 * Usage:
 *   Interactive:
 *     node backend/scripts/create-admin.js
 *   Non-interactive:
 *     node backend/scripts/create-admin.js --email admin.baru@madani.example --password <kata_sandi>
 */

const readline = require('readline');
const bcrypt = require('bcryptjs');

const ADMIN_ROLE_ID = 1;
const ADMIN_ROLE_NAME = 'Admin';
const RESERVED_SUPER_ADMIN_EMAIL = 'superadmin@gmail.com';
const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SENSITIVE_FLAG_PATTERN = /^--(password|pass|pwd|token|secret|hash|key)(?:=|$)/i;

/**
 * Parses and strictly validates CLI arguments without echoing sensitive values.
 * Only '--email <email>' and '--password <password>' are permitted.
 *
 * @param {Array<string>} [argv]
 * @returns {{ email?: string, password?: string }}
 */
function parseArgs(argv = process.argv.slice(2)) {
  const parsed = {};
  const unknownArgs = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i]);

    if (arg === '--email') {
      if (parsed.email !== undefined) {
        throw new Error('Flag "--email" diberikan lebih dari satu kali.');
      }
      const val = argv[i + 1];
      if (val === undefined || String(val).startsWith('--')) {
        throw new Error('Flag "--email" membutuhkan nilai alamat email.');
      }
      parsed.email = String(val);
      i += 1;
      continue;
    }

    if (arg === '--password') {
      if (parsed.password !== undefined) {
        throw new Error('Flag "--password" diberikan lebih dari satu kali.');
      }
      const val = argv[i + 1];
      if (val === undefined) {
        throw new Error('Flag "--password" membutuhkan nilai kata sandi.');
      }
      parsed.password = String(val);
      i += 1;
      continue;
    }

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
    throw new Error(
      `Argumen CLI tidak dikenal atau tidak diizinkan: ${unknownArgs.map((a) => `"${a}"`).join(', ')}. ` +
      'Skrip ini hanya menerima "--email" dan "--password" untuk pembuatan akun Admin (role_id = 1).'
    );
  }

  return parsed;
}

function prompt(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

/**
 * Validates input and creates a brand-new Admin (role_id = 1) user if email is not registered.
 * Refuses to modify any existing user account.
 *
 * @param {object} params
 * @param {string} params.email
 * @param {string} params.password
 * @param {object} [deps]
 * @param {object} [deps.pool]
 * @param {number} [deps.bcryptCost]
 * @param {object} [deps.logger]
 * @returns {Promise<{ exitCode: number, created: boolean, reason?: string }>}
 */
async function createNewAdminAccount({ email, password }, deps = {}) {
  const logger = deps.logger || console;
  const trimmedEmail = typeof email === 'string' ? email.trim() : '';

  if (!trimmedEmail) {
    logger.error('[create-admin] Error: Alamat email wajib diisi.');
    return { exitCode: 1, created: false, reason: 'EMAIL_REQUIRED' };
  }

  if (trimmedEmail.length > 255 || !SIMPLE_EMAIL_REGEX.test(trimmedEmail)) {
    logger.error('[create-admin] Error: Format alamat email tidak valid.');
    return { exitCode: 1, created: false, reason: 'EMAIL_INVALID' };
  }

  const normalizedEmail = trimmedEmail.toLowerCase();

  if (normalizedEmail === RESERVED_SUPER_ADMIN_EMAIL) {
    logger.error(
      `[create-admin] Error: Email "${RESERVED_SUPER_ADMIN_EMAIL}" dicadangkan untuk akun bootstrap Super Admin ` +
      'dan tidak boleh dibuat atau diubah melalui create-admin.js.'
    );
    return { exitCode: 1, created: false, reason: 'EMAIL_RESERVED' };
  }

  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    logger.error('[create-admin] Error: Kata sandi wajib berukuran antara 8 hingga 128 karakter.');
    return { exitCode: 1, created: false, reason: 'PASSWORD_INVALID_LENGTH' };
  }

  const ownsPool = !deps.pool;
  const envConfig = deps.bcryptCost ? { bcryptCost: deps.bcryptCost } : require('../src/config/env');
  const activePool = deps.pool || require('../src/db/pool');

  try {
    // 1. Verify role_id = 1 really corresponds to 'Admin' (never 'Super Admin')
    const [roleRows] = await activePool.query(
      'SELECT role_id, role_name FROM roles WHERE role_id = ? LIMIT 1',
      [ADMIN_ROLE_ID]
    );

    if (
      !Array.isArray(roleRows) ||
      roleRows.length === 0 ||
      String(roleRows[0].role_name) !== ADMIN_ROLE_NAME
    ) {
      logger.error(
        `[create-admin] Error: Prasyarat role tidak valid (role_id = ${ADMIN_ROLE_ID} bukan "${ADMIN_ROLE_NAME}"). ` +
        'Pembuatan akun dibatalkan.'
      );
      return { exitCode: 1, created: false, reason: 'ADMIN_ROLE_INVALID' };
    }

    // 2. Explicit duplicate email check — NEVER overwrite password or mutate existing accounts
    const [existing] = await activePool.query(
      'SELECT user_id, email FROM users WHERE LOWER(TRIM(email)) = ? LIMIT 1',
      [normalizedEmail]
    );

    if (Array.isArray(existing) && existing.length > 0) {
      logger.error(
        `[create-admin] Error: Email "${normalizedEmail}" sudah terdaftar pada sistem. ` +
        'Demi keamanan, skrip ini tidak mengubah kata sandi, status aktif, maupun role akun yang sudah ada.'
      );
      return { exitCode: 1, created: false, reason: 'EMAIL_ALREADY_EXISTS' };
    }

    // 3. Resolve default division ('Knowledge Management' or fallback to ID 9)
    const [divisions] = await activePool.query(
      "SELECT division_id FROM divisions WHERE division_name = 'Knowledge Management' LIMIT 1"
    );
    const divisionId = Array.isArray(divisions) && divisions.length > 0 ? divisions[0].division_id : 9;

    const hashedPassword = await bcrypt.hash(password, envConfig.bcryptCost);

    // 4. Insert strictly with role_id = 1 (Admin) — never Super Admin
    await activePool.query(
      'INSERT INTO users (division_id, role_id, full_name, email, hashed_password, is_active) VALUES (?, ?, ?, ?, ?, 1)',
      [divisionId, ADMIN_ROLE_ID, 'Admin Madani', normalizedEmail, hashedPassword]
    );

    logger.log(`[create-admin] Berhasil membuat akun Admin baru (role_id = ${ADMIN_ROLE_ID}): ${normalizedEmail}`);
    return { exitCode: 0, created: true };
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      logger.error(
        `[create-admin] Error: Email "${normalizedEmail}" sudah terdaftar pada sistem. ` +
        'Pembuatan akun dibatalkan tanpa mengubah data akun yang sudah ada.'
      );
      return { exitCode: 1, created: false, reason: 'EMAIL_ALREADY_EXISTS' };
    }
    logger.error('[create-admin] Terjadi kesalahan:', err.message);
    return { exitCode: 1, created: false, reason: 'RUNTIME_ERROR' };
  } finally {
    if (ownsPool && activePool) {
      try {
        await activePool.end();
      } catch (_endErr) {
        // Ignore pool close error on exit
      }
    }
  }
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (argErr) {
    console.error(`[create-admin] Error: ${argErr.message}`);
    process.exitCode = 1;
    return;
  }

  let email = args.email;
  let password = args.password;

  if (email === undefined) {
    email = (await prompt('Email Admin baru (wajib diisi): ')).trim();
  }

  if (password === undefined) {
    // Preserve untrimmed password semantics consistent with auth.service.js (BR-1.2), strip only trailing CR/LF if any
    password = (await prompt('Kata sandi Admin baru (min 8 karakter): ')).replace(/[\r\n]+$/, '');
  }

  const result = await createNewAdminAccount({ email, password });
  process.exitCode = result.exitCode;
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[create-admin] Kesalahan tak terduga:', err.message);
    process.exitCode = 1;
  });
}

module.exports = {
  ADMIN_ROLE_ID,
  ADMIN_ROLE_NAME,
  RESERVED_SUPER_ADMIN_EMAIL,
  parseArgs,
  createNewAdminAccount,
};
