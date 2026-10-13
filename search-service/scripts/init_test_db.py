import os
import re
from pathlib import Path
import pymysql
from dotenv import load_dotenv

# Base paths
SCRIPTS_DIR = Path(__file__).resolve().parent
SERVICE_DIR = SCRIPTS_DIR.parent
ROOT_DIR = SERVICE_DIR.parent

# Load credentials from .env or .env.test
load_dotenv(SERVICE_DIR / ".env.test")
load_dotenv(SERVICE_DIR / ".env")

DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = int(os.getenv("DB_PORT", 3306))
DB_USER = os.getenv("DB_USER", "root")
DB_PASSWORD = os.getenv("DB_PASSWORD", "")
TEST_DB_NAME = "madani_infosphere_test"


def init_test_database():
    """
    Creates and initializes `madani_infosphere_test` database schema from schema.sql and seed.sql.
    Ensures active database `madani_infosphere` is completely untouched.
    """
    print(f"[INIT_TEST_DB] Connecting to MySQL server at {DB_HOST}:{DB_PORT} as {DB_USER}...")
    server_conn = pymysql.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=DB_USER,
        password=DB_PASSWORD,
        charset="utf8mb4",
        autocommit=True,
    )
    with server_conn.cursor() as cur:
        # Verify active database row count before initialization
        cur.execute("SELECT COUNT(*) AS doc_count FROM madani_infosphere.documents")
        active_docs_before = cur.fetchone()[0]
        print(f"[INIT_TEST_DB] Active DB 'madani_infosphere' document count before: {active_docs_before}")

        # Create test database
        print(f"[INIT_TEST_DB] Creating database '{TEST_DB_NAME}' if not exists...")
        cur.execute(f"CREATE DATABASE IF NOT EXISTS `{TEST_DB_NAME}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;")
    server_conn.close()

    # Connect strictly to madani_infosphere_test
    print(f"[INIT_TEST_DB] Connecting directly to isolated test database '{TEST_DB_NAME}'...")
    test_conn = pymysql.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=DB_USER,
        password=DB_PASSWORD,
        database=TEST_DB_NAME,
        charset="utf8mb4",
        autocommit=True,
    )

    with test_conn.cursor() as cur:
        # Verify current connected database
        cur.execute("SELECT DATABASE()")
        active_connected_db = cur.fetchone()[0]
        if active_connected_db != TEST_DB_NAME:
            raise RuntimeError(f"Connected database mismatch: {active_connected_db} != {TEST_DB_NAME}")

        cur.execute("SET FOREIGN_KEY_CHECKS = 0;")

        def parse_statements(file_path):
            text = file_path.read_text(encoding="utf-8-sig")
            clean_lines = []
            for line in text.splitlines():
                if line.strip().startswith("--"):
                    continue
                clean_lines.append(line)
            combined = "\n".join(clean_lines)
            return [s.strip() for s in combined.split(";") if s.strip()]

        # 1. Execute schema.sql statements
        schema_file = ROOT_DIR / "schema.sql"
        print(f"[INIT_TEST_DB] Executing schema DDL from {schema_file.name}...")
        for stmt in parse_statements(schema_file):
            upper_stmt = stmt.upper()
            if upper_stmt.startswith("CREATE DATABASE") or upper_stmt.startswith("USE "):
                continue
            cur.execute(stmt)

        # 2. Execute seed.sql statements
        seed_file = ROOT_DIR / "seed.sql"
        print(f"[INIT_TEST_DB] Executing seed master data from {seed_file.name}...")
        for stmt in parse_statements(seed_file):
            upper_stmt = stmt.upper()
            if upper_stmt.startswith("USE "):
                continue
            cur.execute(stmt)

        cur.execute("SET FOREIGN_KEY_CHECKS = 1;")

        # Count tables in test database
        cur.execute(f"SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '{TEST_DB_NAME}'")
        table_count = cur.fetchone()[0]
        print(f"[INIT_TEST_DB] Successfully created {table_count} tables in '{TEST_DB_NAME}'.")

    test_conn.close()

    # Re-verify active database remains untouched
    server_conn2 = pymysql.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=DB_USER,
        password=DB_PASSWORD,
        charset="utf8mb4",
        autocommit=True,
    )
    with server_conn2.cursor() as cur:
        cur.execute("SELECT COUNT(*) AS doc_count FROM madani_infosphere.documents")
        active_docs_after = cur.fetchone()[0]
        print(f"[INIT_TEST_DB] Active DB 'madani_infosphere' document count after: {active_docs_after}")
        if active_docs_before != active_docs_after:
            raise RuntimeError("ACTIVE DATABASE COMPROMISED! Document count changed.")
    server_conn2.close()

    print(f"[INIT_TEST_DB] Complete! Isolated database '{TEST_DB_NAME}' is ready for automated testing.")


if __name__ == "__main__":
    init_test_database()
