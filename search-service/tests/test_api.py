import shutil
import tempfile
import unittest
from pathlib import Path

import pymupdf

from app.db import get_db_cursor
from app.main import (
    IndexRequest,
    delete_document_index_endpoint,
    get_index_details,
    health,
    health_db,
    trigger_index_by_body,
    trigger_index_by_param,
)
from fastapi import HTTPException


class TestFastAPIEndpoints(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from tests.test_guard import assert_test_database_isolated
        assert_test_database_isolated()

        with get_db_cursor(commit=False) as (cur, _):
            cur.execute("SELECT user_id FROM users LIMIT 1")
            cls.user_id = cur.fetchone()["user_id"]
            cur.execute("SELECT section_id FROM sections WHERE module = 'program' LIMIT 1")
            cls.section_id = cur.fetchone()["section_id"]
            cur.execute("SELECT category_id FROM categories LIMIT 1")
            cls.category_id = cur.fetchone()["category_id"]

    def setUp(self):
        self.test_dir = tempfile.mkdtemp(prefix="madani_api_test_")
        self.created_doc_ids = []

    def tearDown(self):
        if self.created_doc_ids:
            with get_db_cursor(commit=True) as (cur, _):
                placeholders = ", ".join(["%s"] * len(self.created_doc_ids))
                cur.execute(f"DELETE FROM documents WHERE document_id IN ({placeholders})", tuple(self.created_doc_ids))
        shutil.rmtree(self.test_dir, ignore_errors=True)

    def _create_doc(self, file_path_str: str, file_name: str) -> int:
        with get_db_cursor(commit=True) as (cur, _):
            cur.execute(
                """
                INSERT INTO documents (
                    user_id, section_id, category_id, title, description,
                    file_path, file_name, file_type, file_size, index_status,
                    module, year
                ) VALUES (
                    %s, %s, %s, %s, %s,
                    %s, %s, %s, %s, %s,
                    %s, %s
                )
                """,
                (
                    self.user_id,
                    self.section_id,
                    self.category_id,
                    "Dokumen Uji API FastAPI",
                    "Deskripsi",
                    file_path_str,
                    file_name,
                    "application/pdf",
                    1024,
                    "pending",
                    "program",
                    2026,
                ),
            )
            doc_id = cur.lastrowid
            self.created_doc_ids.append(doc_id)
            return doc_id

    def test_health_endpoints(self):
        h = health()
        self.assertEqual(h["status"], "ok")
        self.assertEqual(h["data"]["status"], "ok")

        h_db = health_db()
        self.assertEqual(h_db["status"], "ok")
        self.assertTrue(h_db["database"])

    def test_trigger_index_by_param_and_body(self):
        pdf_path = Path(self.test_dir) / "endpoint_test.pdf"
        doc = pymupdf.open()
        p = doc.new_page()
        p.insert_text((50, 50), "Dokumen Uji Endpoint REST API Search Service.")
        doc.save(str(pdf_path))
        doc.close()

        doc_id = self._create_doc(str(pdf_path), "endpoint_test.pdf")

        # Test index by param
        res = trigger_index_by_param(doc_id)
        self.assertEqual(res["data"]["index_status"], "indexed")

        # Test get stats
        stats = get_index_details(doc_id)
        self.assertGreater(stats["data"]["total_terms"], 0)

        # Test index by body
        req = IndexRequest(document_id=doc_id)
        res_body = trigger_index_by_body(req)
        self.assertEqual(res_body["data"]["index_status"], "indexed")

        # Test delete
        del_res = delete_document_index_endpoint(doc_id)
        self.assertTrue(del_res["data"]["success"])

    def test_trigger_index_not_found(self):
        with self.assertRaises(HTTPException) as ctx:
            trigger_index_by_param(99999999)
        self.assertEqual(ctx.exception.status_code, 404)


if __name__ == "__main__":
    unittest.main()
