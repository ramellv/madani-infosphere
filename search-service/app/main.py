from fastapi import FastAPI
from app.db import get_db_connection

app = FastAPI(title="Madani Search Service")


@app.get("/health")
def health():
    return {
        "status": "ok"
    }


@app.get("/health-db")
def health_db():
    connection = get_db_connection()

    try:
        cursor = connection.cursor()
        cursor.execute("SELECT 1")
        result = cursor.fetchone()

        return {
            "status": "ok",
            "database": result[0] == 1
        }

    finally:
        cursor.close()
        connection.close()
