import os
import sys
import unittest
from pathlib import Path

# Ensure search-service is in sys.path
SERVICE_DIR = Path(__file__).resolve().parent
if str(SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(SERVICE_DIR))

# Default to isolated test environment when not explicitly provided by caller
os.environ.setdefault("ENVIRONMENT", "test")
os.environ.setdefault("DB_NAME", "madani_infosphere_revision2_test")

from app.utils.safety import REQUIRED_TEST_DB


UNIT_TEST_MODULES = [
    "tests.test_preprocessor",
    "tests.test_extractor",
    "tests.test_safety_guard",
    "tests.test_summarizer",
]

DB_TEST_MODULES = [
    "tests.test_indexer",
    "tests.test_pipeline",
    "tests.test_api",
    "tests.test_searcher",
]


def _verify_database_safety_guard():
    """
    Runs database isolation preflight check before any DB test suite can execute.
    Fails closed (exits with status 1) if validation fails.
    """
    print("\n[SAFETY GUARD] Verifying database isolation before running database suites...")
    try:
        from app.utils.safety import assert_test_database_isolated
        assert_test_database_isolated()
        print(f"[SAFETY GUARD] PASSED: Verified connection to isolated '{REQUIRED_TEST_DB}'.")
    except Exception as err:
        print(f"\n[SAFETY GUARD ERROR] {err}")
        print("\n[ACTION REQUIRED] Ensure isolated test database configuration is valid before running DB suites.")
        sys.exit(1)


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

    if target == "db":
        _verify_database_safety_guard()
        success = run_suites(DB_TEST_MODULES, f"DATABASE INTEGRATION TESTS (Isolated {REQUIRED_TEST_DB})")
        sys.exit(0 if success else 1)

    if target == "all":
        _verify_database_safety_guard()
        unit_success = run_suites(UNIT_TEST_MODULES, "PHASE 1: UNIT TESTS")
        if not unit_success:
            print("\n[ERROR] Unit tests failed. Aborting database tests.")
            sys.exit(1)

        db_success = run_suites(DB_TEST_MODULES, "PHASE 2: DATABASE INTEGRATION TESTS")
        sys.exit(0 if db_success else 1)

    # Single file / module target
    if target.endswith(".py"):
        target_mod = "tests." + Path(target).stem
    elif target.startswith("tests."):
        target_mod = target
    else:
        target_mod = f"tests.{target}"

    if target_mod in UNIT_TEST_MODULES:
        success = run_suites([target_mod], f"SINGLE UNIT SUITE: {target_mod}")
        sys.exit(0 if success else 1)

    if target_mod in DB_TEST_MODULES:
        _verify_database_safety_guard()
        success = run_suites([target_mod], f"SINGLE DB SUITE: {target_mod}")
        sys.exit(0 if success else 1)

    print(
        f"\n[SAFETY_GUARD_ABORT] Unknown or unregistered test suite '{target_mod}'. "
        f"Execution aborted (fail-closed)."
    )
    sys.exit(1)


if __name__ == "__main__":
    main()
