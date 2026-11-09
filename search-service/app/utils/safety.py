import os
from pathlib import Path

try:
    import pymysql
except ImportError:
    pymysql = None

from app.config import DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, get_upload_dir

REQUIRED_TEST_DB = "madani_infosphere_revision2_test"
PROHIBITED_DBS = {
    "madani_infosphere",
    "madani_infosphere_backup_test",
    "madani_infosphere_test",
    "madani_infosphere_revision1_test",
    "madani_infosphere_fresh_install_test",
    "madani_infosphere_migration_upgrade_test",
    "madani_infosphere_migration_20261024_test",
}


def assert_test_config_isolated(environment=None, db_name=None, upload_dir=None):
    """
    Validates test environment variables and upload directory configuration
    synchronously without opening a database connection (fail-closed).
    """
    env_mode_raw = environment if environment is not None else os.getenv("ENVIRONMENT")
    env_mode = env_mode_raw.strip() if isinstance(env_mode_raw, str) else ""
    if env_mode != "test":
        raise RuntimeError(
            f"[SAFETY_GUARD_ABORT] Operasi tulis dibatalkan! "
            f"Environment ENVIRONMENT terdeteksi '{env_mode_raw}', bukan 'test'."
        )

    env_db_raw = db_name if db_name is not None else os.getenv("DB_NAME")
    env_db = env_db_raw.strip() if isinstance(env_db_raw, str) else ""
    if not env_db:
        raise RuntimeError(
            "[SAFETY_GUARD_ABORT] Operasi tulis dibatalkan! "
            "Environment DB_NAME kosong atau tidak terdefinisi."
        )

    if env_db in PROHIBITED_DBS:
        raise RuntimeError(
            f"[SAFETY_GUARD_ABORT] Operasi dibatalkan! "
            f"Environment DB_NAME terdeteksi mengarah ke database terlarang '{env_db}'! "
            f"Pengujian DILARANG MUTLAK menyentuh database operasional atau database terlarang."
        )

    if env_db != REQUIRED_TEST_DB:
        raise RuntimeError(
            f"[SAFETY_GUARD_ABORT] Operasi tulis dibatalkan! "
            f"Environment DB_NAME terdeteksi '{env_db}', bukan '{REQUIRED_TEST_DB}'. "
            f"Pengujian DILARANG MUTLAK dijalankan pada database selain '{REQUIRED_TEST_DB}'!"
        )

    # Validate upload directory isolation
    raw_upload_dir = upload_dir if upload_dir is not None else get_upload_dir()
    upload_str = str(raw_upload_dir).replace("\\", "/").lower()
    if "backend/uploads" in upload_str and "backend/uploads_test" not in upload_str:
        raise RuntimeError(
            f"[SAFETY_GUARD_ABORT] Direktori upload terdeteksi mengarah ke folder produksi: '{raw_upload_dir}'! "
            f"Pengujian wajib menggunakan direktori terisolasi 'backend/uploads_test'."
        )

    return {"db_name": env_db, "upload_dir": str(raw_upload_dir)}


def assert_test_database_isolated():
    """
    Enforces absolute data isolation before running test suites that write to the database.

    Verifies:
      1. Environment variable ENVIRONMENT == 'test' (no fallback).
      2. Environment variable DB_NAME == 'madani_infosphere_revision2_test'.
      3. Environment variable DB_NAME is NOT in PROHIBITED_DBS.
      4. UPLOAD_DIR does NOT point to production 'backend/uploads'.
      5. Live PyMySQL connection handshake: SELECT DATABASE() == 'madani_infosphere_revision2_test'
         and active database is NOT in PROHIBITED_DBS.

    If any check fails, immediately raises RuntimeError, halting the test before
    any DML, INSERT, UPDATE, DELETE, or reindex operations can execute.
    """
    global pymysql
    assert_test_config_isolated()

    if pymysql is None:
        try:
            import pymysql as _pymysql
            pymysql = _pymysql
        except ImportError as err:
            raise RuntimeError(
                f"[SAFETY_GUARD_ABORT] Driver pymysql diperlukan untuk koneksi database: {err}"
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

    if not actual_db:
        raise RuntimeError(
            "[SAFETY_GUARD_ABORT] Koneksi MySQL aktif tidak mengembalikan nama database (SELECT DATABASE() bernilai NULL)!"
        )

    if actual_db in PROHIBITED_DBS:
        raise RuntimeError(
            f"[SAFETY_GUARD_ABORT] Koneksi MySQL aktif terhubung ke database terlarang '{actual_db}'! "
            f"Pengujian dibatalkan seketika demi integritas data."
        )

    if actual_db != REQUIRED_TEST_DB:
        raise RuntimeError(
            f"[SAFETY_GUARD_ABORT] Koneksi MySQL aktif terhubung ke database '{actual_db}', "
            f"BUKAN '{REQUIRED_TEST_DB}'! Pengujian dibatalkan seketika demi integritas data."
        )
