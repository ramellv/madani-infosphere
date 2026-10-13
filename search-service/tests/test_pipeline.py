import shutil
import tempfile
import unittest
from pathlib import Path

import docx
import pymupdf

from app.db import get_db_cursor
from app.pipeline import process_document, remove_document_index, resolve_file_path


class TestPipeline(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from tests.test_guard import assert_test_database_isolated
        assert_test_database_isolated()

        # Obtain valid FK references once
        with get_db_cursor(commit=False) as (cur, _):
            cur.execute("SELECT user_id FROM users LIMIT 1")
            cls.user_id = cur.fetchone()["user_id"]
            cur.execute("SELECT section_id FROM sections WHERE module = 'program' LIMIT 1")
            cls.section_id = cur.fetchone()["section_id"]
            cur.execute("SELECT category_id FROM categories LIMIT 1")
            cls.category_id = cur.fetchone()["category_id"]

    def setUp(self):
        # Use an isolated temp directory for physical test files
        self.test_dir = tempfile.mkdtemp(prefix="madani_pipe_test_")
        self.created_doc_ids = []

    def tearDown(self):
        # Remove isolated database records
        if self.created_doc_ids:
            with get_db_cursor(commit=True) as (cur, _):
                placeholders = ", ".join(["%s"] * len(self.created_doc_ids))
                cur.execute(f"DELETE FROM documents WHERE document_id IN ({placeholders})", tuple(self.created_doc_ids))
        # Remove physical test files
        shutil.rmtree(self.test_dir, ignore_errors=True)

    def _create_document_record(self, file_path_str: str, file_name: str, file_type: str) -> int:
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
                    f"Dokumen Pipeline {file_name}",
                    "Deskripsi uji pipeline otomatis",
                    file_path_str,
                    file_name,
                    file_type,
                    1024,
                    "pending",
                    "program",
                    2026,
                ),
            )
            doc_id = cur.lastrowid
            self.created_doc_ids.append(doc_id)
            return doc_id

    def test_pipeline_pdf_with_text(self):
        """Valid PDF with text should be successfully processed and marked 'indexed'."""
        pdf_path = Path(self.test_dir) / "valid.pdf"
        doc = pymupdf.open()
        page = doc.new_page()
        page.insert_text((50, 50), "Restorasi Gambut dan Tata Kelola Lahan Gambut Berkelanjutan di Kalimantan.")
        doc.save(str(pdf_path))
        doc.close()

        doc_id = self._create_document_record(str(pdf_path), "valid.pdf", "application/pdf")

        res = process_document(doc_id)
        self.assertTrue(res["success"])
        self.assertEqual(res["index_status"], "indexed")
        self.assertGreater(res["terms_count"], 0)

        # Verify DB status
        with get_db_cursor(commit=False) as (cur, _):
            cur.execute("SELECT index_status FROM documents WHERE document_id = %s", (doc_id,))
            self.assertEqual(cur.fetchone()["index_status"], "indexed")

            cur.execute("SELECT COUNT(*) AS c FROM document_index WHERE document_id = %s", (doc_id,))
            self.assertGreater(cur.fetchone()["c"], 0)

    def test_pipeline_docx_with_text(self):
        """Valid Word DOCX should be successfully indexed."""
        docx_path = Path(self.test_dir) / "valid.docx"
        d = docx.Document()
        d.add_paragraph("Analisis Dampak Perubahan Iklim terhadap Keanekaragaman Hayati.")
        d.save(str(docx_path))

        doc_id = self._create_document_record(str(docx_path), "valid.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")

        res = process_document(doc_id)
        self.assertTrue(res["success"])
        self.assertEqual(res["index_status"], "indexed")
        self.assertGreater(res["terms_count"], 0)

    def test_pipeline_csv_with_text(self):
        """Valid CSV file should be successfully indexed."""
        csv_path = Path(self.test_dir) / "valid.csv"
        csv_path.write_text("Sektor,Emisi,Mitigasi\nKehutanan,150000,Rehabilitasi Mangrove\n", encoding="utf-8")

        doc_id = self._create_document_record(str(csv_path), "valid.csv", "text/csv")

        res = process_document(doc_id)
        self.assertTrue(res["success"])
        self.assertEqual(res["index_status"], "indexed")
        self.assertGreater(res["terms_count"], 0)

    def test_pipeline_scanned_or_blank_pdf(self):
        """Blank or scanned PDF without text layer must be marked 'no_text'."""
        pdf_path = Path(self.test_dir) / "scanned_blank.pdf"
        doc = pymupdf.open()
        doc.new_page()
        doc.save(str(pdf_path))
        doc.close()

        doc_id = self._create_document_record(str(pdf_path), "scanned_blank.pdf", "application/pdf")

        res = process_document(doc_id)
        self.assertTrue(res["success"])
        self.assertEqual(res["index_status"], "no_text")
        self.assertEqual(res["terms_count"], 0)

        with get_db_cursor(commit=False) as (cur, _):
            cur.execute("SELECT index_status FROM documents WHERE document_id = %s", (doc_id,))
            self.assertEqual(cur.fetchone()["index_status"], "no_text")

            cur.execute("SELECT COUNT(*) AS c FROM document_index WHERE document_id = %s", (doc_id,))
            self.assertEqual(cur.fetchone()["c"], 0)

    def test_pipeline_empty_zero_byte_file(self):
        """Empty 0-byte file must be marked 'no_text' without crashing."""
        empty_path = Path(self.test_dir) / "empty.pdf"
        empty_path.write_bytes(b"")

        doc_id = self._create_document_record(str(empty_path), "empty.pdf", "application/pdf")

        res = process_document(doc_id)
        self.assertTrue(res["success"])
        self.assertEqual(res["index_status"], "no_text")

    def test_pipeline_corrupt_file(self):
        """Corrupted document file must be marked 'failed' and not report success."""
        corrupt_path = Path(self.test_dir) / "corrupt.pdf"
        corrupt_path.write_bytes(b"%PDF-1.4 Broken corrupt document data")

        doc_id = self._create_document_record(str(corrupt_path), "corrupt.pdf", "application/pdf")

        res = process_document(doc_id)
        self.assertFalse(res["success"])
        self.assertEqual(res["index_status"], "failed")

        with get_db_cursor(commit=False) as (cur, _):
            cur.execute("SELECT index_status FROM documents WHERE document_id = %s", (doc_id,))
            self.assertEqual(cur.fetchone()["index_status"], "failed")

    def test_pipeline_file_not_found(self):
        """Missing physical file on disk must be marked 'failed' without server crash."""
        doc_id = self._create_document_record("documents/2026/non_existent_file.pdf", "non_existent.pdf", "application/pdf")

        res = process_document(doc_id)
        self.assertFalse(res["success"])
        self.assertEqual(res["index_status"], "failed")

        with get_db_cursor(commit=False) as (cur, _):
            cur.execute("SELECT index_status FROM documents WHERE document_id = %s", (doc_id,))
            self.assertEqual(cur.fetchone()["index_status"], "failed")

    def test_pipeline_xlsx_marked_no_text(self):
        """XLSX file must be marked 'no_text' without extracting text."""
        xlsx_path = Path(self.test_dir) / "table.xlsx"
        xlsx_path.write_bytes(b"mock excel data")

        doc_id = self._create_document_record(str(xlsx_path), "table.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")

        res = process_document(doc_id)
        self.assertTrue(res["success"])
        self.assertEqual(res["index_status"], "no_text")

        with get_db_cursor(commit=False) as (cur, _):
            cur.execute("SELECT index_status FROM documents WHERE document_id = %s", (doc_id,))
            self.assertEqual(cur.fetchone()["index_status"], "no_text")

    def test_pipeline_reindex_and_removal(self):
        """Re-indexing should update terms and removal should clean index rows."""
        pdf_path = Path(self.test_dir) / "sync.pdf"
        doc = pymupdf.open()
        page = doc.new_page()
        page.insert_text((50, 50), "Kemitraan Konservasi Alam Nusantara.")
        doc.save(str(pdf_path))
        doc.close()

        doc_id = self._create_document_record(str(pdf_path), "sync.pdf", "application/pdf")

        # Initial index
        res1 = process_document(doc_id)
        self.assertEqual(res1["index_status"], "indexed")

        # Re-index
        res2 = process_document(doc_id)
        self.assertEqual(res2["index_status"], "indexed")

        # Remove index
        remove_res = remove_document_index(doc_id)
        self.assertTrue(remove_res["success"])

        with get_db_cursor(commit=False) as (cur, _):
            cur.execute("SELECT COUNT(*) AS c FROM document_index WHERE document_id = %s", (doc_id,))
            self.assertEqual(cur.fetchone()["c"], 0)


if __name__ == "__main__":
    unittest.main()
