'use strict';

/**
 * scripts/create-admin.js
 * Admin bootstrap / password management script (PRD §4.7 / AC-1.17).
 *
 * Usage:
 *   Interactive:
 *     node scripts/create-admin.js
 *   Non-interactive:
 *     node scripts/create-admin.js --email admin@madani.example --password secretpassword
 */

const readline = require('readline');
const bcrypt = require('bcryptjs');
const env = require('../src/config/env');
const pool = require('../src/db/pool');

function parseArgs() {
  const args = process.argv.slice(2);
  const parsed = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--email' && args[i + 1]) {
      parsed.email = args[++i];
    } else if (args[i] === '--password' && args[i + 1]) {
      parsed.password = args[++i];
    }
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
      resolve(answer.trim());
    });
  });
}

async function main() {
  const args = parseArgs();
  let email = args.email;
  let password = args.password;

  if (!email) {
    const inputEmail = await prompt('Email admin (default: superadmin@gmail.com): ');
    email = inputEmail || 'superadmin@gmail.com';
  }

  if (!password) {
    password = await prompt('Kata sandi admin (min 8 karakter): ');
  }

  if (!password || password.length < 8) {
    console.error('Error: Kata sandi minimal 8 karakter.');
    process.exit(1);
  }

  const normalizedEmail = email.trim().toLowerCase();

  try {
    const [existing] = await pool.query('SELECT user_id, email FROM users WHERE email = ?', [
      normalizedEmail,
    ]);

    const hashedPassword = await bcrypt.hash(password, env.bcryptCost);

    if (existing.length > 0) {
      await pool.query('UPDATE users SET hashed_password = ?, is_active = 1 WHERE email = ?', [
        hashedPassword,
        normalizedEmail,
      ]);
      console.log(`[create-admin] Berhasil memperbarui kata sandi untuk akun terdaftar: ${normalizedEmail}`);
    } else {
      // Find division Knowledge Management or fallback to 9
      const [divisions] = await pool.query(
        "SELECT division_id FROM divisions WHERE division_name = 'Knowledge Management' LIMIT 1"
      );
      const divisionId = divisions.length > 0 ? divisions[0].division_id : 9;

      await pool.query(
        'INSERT INTO users (division_id, role_id, full_name, email, hashed_password, is_active) VALUES (?, 1, ?, ?, ?, 1)',
        [divisionId, 'Admin Madani', normalizedEmail, hashedPassword]
      );
      console.log(`[create-admin] Berhasil membuat akun Admin baru: ${normalizedEmail}`);
    }
  } catch (err) {
    console.error('[create-admin] Terjadi kesalahan:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main();
}
