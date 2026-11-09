"""
tests/test_guard.py
Backwards-compatible bridge for test suites.
Re-exports safety guard functions and constants from app.utils.safety,
and provides pymysql for mock patching in tests.
"""
try:
    import pymysql
except ImportError:
    pymysql = None

from app.utils.safety import (
    REQUIRED_TEST_DB,
    PROHIBITED_DBS,
    assert_test_config_isolated,
    assert_test_database_isolated,
)

__all__ = [
    "REQUIRED_TEST_DB",
    "PROHIBITED_DBS",
    "assert_test_config_isolated",
    "assert_test_database_isolated",
    "pymysql",
]
