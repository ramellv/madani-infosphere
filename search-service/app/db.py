import os
import pymysql
from contextlib import contextmanager
from app.config import DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME


def get_active_database_name() -> str:
    """Returns the database name currently configured in environment or config."""
    return os.getenv("DB_NAME", DB_NAME)


def get_db_connection(cursorclass=None, database=None):
    """
    Creates and returns a new PyMySQL database connection.
    Caller is responsible for closing the connection or using get_db_cursor().
    """
    target_database = database or os.getenv("DB_NAME", DB_NAME)
    kwargs = {
        "host": DB_HOST,
        "port": DB_PORT,
        "user": DB_USER,
        "password": DB_PASSWORD,
        "database": target_database,
        "charset": "utf8mb4",
        "autocommit": False,
    }
    if cursorclass:
        kwargs["cursorclass"] = cursorclass
    return pymysql.connect(**kwargs)


@contextmanager
def get_db_cursor(dict_cursor=True, commit=False, database=None):
    """
    Context manager that yields a cursor and safely manages connection and transaction.
    If commit=True, automatically commits on successful exit, rollbacks on error.
    """
    cursorclass = pymysql.cursors.DictCursor if dict_cursor else None
    connection = get_db_connection(cursorclass=cursorclass, database=database)
    cursor = connection.cursor()
    try:
        yield cursor, connection
        if commit:
            connection.commit()
    except Exception:
        if commit:
            connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()
