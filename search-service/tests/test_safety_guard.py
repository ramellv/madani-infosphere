import os
import unittest
from unittest.mock import MagicMock, patch
from tests.test_guard import (
    assert_test_config_isolated,
    assert_test_database_isolated,
    REQUIRED_TEST_DB,
    PROHIBITED_DBS,
)


class TestSafetyGuard(unittest.TestCase):
    """
    Pure unit test suite validating that the Safety Guard accurately aborts
    when non-test environments or active/prohibited databases are targeted,
    without opening any real database connection during unit test execution.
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

        with patch("tests.test_guard.pymysql.connect") as mock_connect:
            with self.assertRaises(RuntimeError) as ctx:
                assert_test_database_isolated()
            mock_connect.assert_not_called()

        self.assertIn("SAFETY_GUARD_ABORT", str(ctx.exception))
        self.assertIn("madani_infosphere", str(ctx.exception))

    def test_guard_rejects_backup_test_database(self):
        """Must immediately raise RuntimeError if DB_NAME is set to 'madani_infosphere_backup_test'."""
        os.environ["DB_NAME"] = "madani_infosphere_backup_test"
        os.environ["ENVIRONMENT"] = "test"

        with patch("tests.test_guard.pymysql.connect") as mock_connect:
            with self.assertRaises(RuntimeError) as ctx:
                assert_test_database_isolated()
            mock_connect.assert_not_called()

        self.assertIn("SAFETY_GUARD_ABORT", str(ctx.exception))
        self.assertIn("madani_infosphere_backup_test", str(ctx.exception))

    def test_guard_rejects_legacy_test_database(self):
        """Must immediately raise RuntimeError if DB_NAME is set to legacy or disposable test DBs."""
        for legacy_db in (
            "madani_infosphere_test",
            "madani_infosphere_revision1_test",
            "madani_infosphere_fresh_install_test",
            "madani_infosphere_migration_upgrade_test",
            "madani_infosphere_migration_20261024_test",
        ):
            os.environ["DB_NAME"] = legacy_db
            os.environ["ENVIRONMENT"] = "test"

            with patch("tests.test_guard.pymysql.connect") as mock_connect:
                with self.assertRaises(RuntimeError) as ctx:
                    assert_test_database_isolated()
                mock_connect.assert_not_called()

            self.assertIn("SAFETY_GUARD_ABORT", str(ctx.exception))
            self.assertIn(legacy_db, str(ctx.exception))

    def test_guard_rejects_non_test_environment(self):
        """Must immediately raise RuntimeError if ENVIRONMENT is not 'test' or is empty."""
        for invalid_env in ("development", "production", "", "   "):
            os.environ["DB_NAME"] = REQUIRED_TEST_DB
            os.environ["ENVIRONMENT"] = invalid_env

            with patch("tests.test_guard.pymysql.connect") as mock_connect:
                with self.assertRaises(RuntimeError) as ctx:
                    assert_test_database_isolated()
                mock_connect.assert_not_called()

            self.assertIn("SAFETY_GUARD_ABORT", str(ctx.exception))

    def test_guard_rejects_arbitrary_database(self):
        """Must raise RuntimeError if DB_NAME is an arbitrary other database or empty."""
        for bad_db in ("other_database", "", "   "):
            os.environ["DB_NAME"] = bad_db
            os.environ["ENVIRONMENT"] = "test"

            with patch("tests.test_guard.pymysql.connect") as mock_connect:
                with self.assertRaises(RuntimeError) as ctx:
                    assert_test_database_isolated()
                mock_connect.assert_not_called()

            self.assertIn("SAFETY_GUARD_ABORT", str(ctx.exception))

    def test_guard_accepts_valid_isolated_test_database(self):
        """Must pass config check and mocked DB handshake when configured to 'madani_infosphere_revision2_test'."""
        self.assertEqual(REQUIRED_TEST_DB, "madani_infosphere_revision2_test")
        os.environ["DB_NAME"] = REQUIRED_TEST_DB
        os.environ["ENVIRONMENT"] = "test"

        # 1. Config-only check succeeds without touching pymysql
        cfg = assert_test_config_isolated()
        self.assertEqual(cfg["db_name"], REQUIRED_TEST_DB)

        # 2. Handshake check succeeds with mocked connection returning REQUIRED_TEST_DB
        mock_conn = MagicMock()
        mock_cursor = MagicMock()
        mock_cursor.fetchone.return_value = (REQUIRED_TEST_DB,)
        mock_conn.cursor.return_value.__enter__.return_value = mock_cursor

        with patch("tests.test_guard.pymysql.connect", return_value=mock_conn) as mock_connect:
            assert_test_database_isolated()
            mock_connect.assert_called_once()
            mock_conn.close.assert_called_once()

        # 3. Handshake rejects if server returns prohibited database despite valid env
        mock_cursor.fetchone.return_value = ("madani_infosphere",)
        with patch("tests.test_guard.pymysql.connect", return_value=mock_conn):
            with self.assertRaises(RuntimeError) as ctx:
                assert_test_database_isolated()
            self.assertIn("SAFETY_GUARD_ABORT", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
