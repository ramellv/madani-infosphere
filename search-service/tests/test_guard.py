import os
import pymysql
from app.config import DB_HOST, DB_PORT, DB_USER, DB_PASSWORD

REQUIRED_TEST_DB = "madani_infosphere_test"


def assert_test_database_isolated():
    """
    Enforces absolute data isolation before running test suites that write to the database.
    
    Verifies:
      1. Environment variable DB_NAME == 'madani_infosphere_test'.
      2. Environment variable ENVIRONMENT == 'test'.
      3. Live PyMySQL connection handshake: SELECT DATABASE() == 'madani_infosphere_test'.
      
    If any check fails, immediately raises RuntimeError, halting the test before
    any DML, INSERT, UPDATE, DELETE, or reindex operations can execute.
    """
    env_db = os.getenv("DB_NAME")
    if env_db != REQUIRED_TEST_DB:
        raise RuntimeError(
            f"[SAFETY_GUARD_ABORT] Operasi tulis dibatalkan! "
            f"Environment DB_NAME terdeteksi '{env_db}', bukan '{REQUIRED_TEST_DB}'. "
            f"Pengujian DILARANG MUTLAK dijalankan pada database aktif 'madani_infosphere'!"
        )

    env_mode = os.getenv("ENVIRONMENT")
    if env_mode != "test":
        raise RuntimeError(
            f"[SAFETY_GUARD_ABORT] Operasi tulis dibatalkan! "
            f"Environment ENVIRONMENT terdeteksi '{env_mode}', bukan 'test'."
        )

    # Validate active database on live MySQL connection
    try:
        conn = pymysql.connect(
            host=DB_HOST,
            port=DB_PORT,
            user=DB_USER,
            password=DB_PASSWORD,
            database=REQUIRED_TEST_DB,
            charset="utf8mb4",
            autocommit=False,
        )
        with conn.cursor() as cur:
            cur.execute("SELECT DATABASE() AS active_db")
            row = cur.fetchone()
            actual_db = row[0] if isinstance(row, (tuple, list)) else (row.get("active_db") if isinstance(row, dict) else None)
        conn.close()
    except Exception as err:
        raise RuntimeError(
            f"[SAFETY_GUARD_ABORT] Gagal menghubungkan ke database uji '{REQUIRED_TEST_DB}': {err}. "
            f"Seluruh operasi pengujian dihentikan sebelum menyentuh data apa pun."
        )

    if actual_db != REQUIRED_TEST_DB:
        raise RuntimeError(
            f"[SAFETY_GUARD_ABORT] Koneksi MySQL aktif terhubung ke database '{actual_db}', "
            f"BUKAN '{REQUIRED_TEST_DB}'! Pengujian dibatalkan seketika demi integritas data."
        )
