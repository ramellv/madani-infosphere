import os
import unittest
from tests.test_guard import assert_test_database_isolated, REQUIRED_TEST_DB


class TestSafetyGuard(unittest.TestCase):
    """
    Unit test suite validating that the Safety Guard accurately aborts
    when non-test environments or active databases are targeted.
    """

    def setUp(self):
        # Store original environment state
        self._orig_db_name = os.environ.get("DB_NAME")
        self._orig_env = os.environ.get("ENVIRONMENT")

    def tearDown(self):
        # Restore original environment state
        if self._orig_db_name is not None:
            os.environ["DB_NAME"] = self._orig_db_name
        else:
            os.environ.pop("DB_NAME", None)

        if self._orig_env is not None:
            os.environ["ENVIRONMENT"] = self._orig_env
        else:
            os.environ.pop("ENVIRONMENT", None)

    def test_guard_rejects_active_production_database(self):
        """Must immediately raise RuntimeError if DB_NAME is set to 'madani_infosphere'."""
        os.environ["DB_NAME"] = "madani_infosphere"
        os.environ["ENVIRONMENT"] = "test"

        with self.assertRaises(RuntimeError) as ctx:
            assert_test_database_isolated()

        self.assertIn("SAFETY_GUARD_ABORT", str(ctx.exception))
        self.assertIn("madani_infosphere", str(ctx.exception))

    def test_guard_rejects_non_test_environment(self):
        """Must immediately raise RuntimeError if ENVIRONMENT is not 'test'."""
        os.environ["DB_NAME"] = REQUIRED_TEST_DB
        os.environ["ENVIRONMENT"] = "development"

        with self.assertRaises(RuntimeError) as ctx:
            assert_test_database_isolated()

        self.assertIn("SAFETY_GUARD_ABORT", str(ctx.exception))
        self.assertIn("development", str(ctx.exception))

    def test_guard_rejects_arbitrary_database(self):
        """Must raise RuntimeError if DB_NAME is an arbitrary other database."""
        os.environ["DB_NAME"] = "other_database"
        os.environ["ENVIRONMENT"] = "test"

        with self.assertRaises(RuntimeError) as ctx:
            assert_test_database_isolated()

        self.assertIn("SAFETY_GUARD_ABORT", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
