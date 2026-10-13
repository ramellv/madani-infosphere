import os
import sys
import unittest
from pathlib import Path

# Ensure search-service is in sys.path
SERVICE_DIR = Path(__file__).resolve().parent
if str(SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(SERVICE_DIR))

# Force isolated test environment
os.environ["ENVIRONMENT"] = "test"
os.environ["DB_NAME"] = "madani_infosphere_test"

from tests.test_guard import assert_test_database_isolated, REQUIRED_TEST_DB


UNIT_TEST_MODULES = [
    "tests.test_preprocessor",
    "tests.test_extractor",
    "tests.test_safety_guard",
]

DB_TEST_MODULES = [
    "tests.test_indexer",
    "tests.test_pipeline",
    "tests.test_api",
    "tests.test_searcher",
]


def run_suites(module_names, suite_title="TEST SUITE"):
    print("=" * 70)
    print(f"RUNNING: {suite_title}")
    print(f"Target Database: {os.getenv('DB_NAME')} | Environment: {os.getenv('ENVIRONMENT')}")
    print("=" * 70)

    loader = unittest.TestLoader()
    suite = unittest.TestSuite()

    for mod_name in module_names:
        try:
            mod_suite = loader.loadTestsFromName(mod_name)
            suite.addTests(mod_suite)
        except Exception as err:
            print(f"[LOAD ERROR] Failed to load {mod_name}: {err}")
            return False

    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)
    return result.wasSuccessful()


def main():
    target = sys.argv[1].lower() if len(sys.argv) > 1 else "all"

    print("\n[ISOLATED TEST RUNNER] Initializing Madani Infosphere test execution...")

    if target in ("unit", "safe"):
        success = run_suites(UNIT_TEST_MODULES, "UNIT TESTS (In-Memory & Safe File I/O)")
        sys.exit(0 if success else 1)

    # For DB tests or 'all', verify the safety guard first
    print("\n[SAFETY GUARD] Verifying database isolation before running database suites...")
    try:
        assert_test_database_isolated()
        print(f"[SAFETY GUARD] PASSED: Verified connection to isolated '{REQUIRED_TEST_DB}'.")
    except Exception as err:
        print(f"\n[SAFETY GUARD ERROR] {err}")
        print("\n[ACTION REQUIRED] Run 'python scripts/init_test_db.py' to initialize the test database first.")
        sys.exit(1)

    if target == "db":
        success = run_suites(DB_TEST_MODULES, "DATABASE INTEGRATION TESTS (Isolated madani_infosphere_test)")
        sys.exit(0 if success else 1)

    if target == "all":
        unit_success = run_suites(UNIT_TEST_MODULES, "PHASE 1: UNIT TESTS")
        if not unit_success:
            print("\n[ERROR] Unit tests failed. Aborting database tests.")
            sys.exit(1)

        db_success = run_suites(DB_TEST_MODULES, "PHASE 2: DATABASE INTEGRATION TESTS")
        sys.exit(0 if db_success else 1)

    # Single file target
    if target.endswith(".py"):
        target_mod = "tests." + Path(target).stem
    elif target.startswith("tests."):
        target_mod = target
    else:
        target_mod = f"tests.{target}"

    is_db_test = target_mod in DB_TEST_MODULES
    if is_db_test:
        assert_test_database_isolated()

    success = run_suites([target_mod], f"SINGLE SUITE: {target_mod}")
    sys.exit(0 if success else 1)


if __name__ == "__main__":
    main()
