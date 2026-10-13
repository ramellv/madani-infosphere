import unittest
from app.db import get_db_cursor
from app.indexer import (
    compute_tf_idf_for_document,
    save_document_index,
    delete_document_index,
    get_document_index_stats,
)


class TestIndexer(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from tests.test_guard import assert_test_database_isolated
        assert_test_database_isolated()

    def setUp(self):
        # Create an isolated temporary test document in MariaDB
        with get_db_cursor(commit=True) as (cur, _):
            cur.execute("SELECT user_id FROM users LIMIT 1")
            user_id = cur.fetchone()["user_id"]
            cur.execute("SELECT section_id FROM sections WHERE module = 'program' LIMIT 1")
            section_id = cur.fetchone()["section_id"]
            cur.execute("SELECT category_id FROM categories LIMIT 1")
            category_id = cur.fetchone()["category_id"]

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
                    user_id,
                    section_id,
                    category_id,
                    "Dokumen Uji Indexer Terisolasi",
                    "Deskripsi uji",
                    "documents/2026/test_indexer.pdf",
                    "test_indexer.pdf",
                    "application/pdf",
                    1024,
                    "pending",
                    "program",
                    2026,
                ),
            )
            self.doc_id = cur.lastrowid

    def tearDown(self):
        # Cleanly remove the isolated test document (cascades to document_index)
        with get_db_cursor(commit=True) as (cur, _):
            cur.execute("DELETE FROM documents WHERE document_id = %s", (self.doc_id,))

    def test_compute_tf_idf_scores(self):
        """Should calculate TF, IDF, and TF-IDF accurately."""
        tokens = ["hutan", "hutan", "lindung", "gambut"]

        with get_db_cursor(commit=False) as (cur, _):
            rows = compute_tf_idf_for_document(self.doc_id, tokens, cur)

        self.assertEqual(len(rows), 3)  # 3 unique terms: hutan, lindung, gambut

        # Map by term
        term_map = {r[1]: {"tf": r[2], "idf": r[3], "score": r[4]} for r in rows}

        # 'hutan' appears 2 times out of 4 tokens -> TF = 2/4 = 0.5
        self.assertAlmostEqual(term_map["hutan"]["tf"], 0.5, places=4)
        # 'lindung' appears 1 time out of 4 tokens -> TF = 1/4 = 0.25
        self.assertAlmostEqual(term_map["lindung"]["tf"], 0.25, places=4)

        # IDF must be positive and >= 1.0 due to smoothing
        self.assertGreaterEqual(term_map["hutan"]["idf"], 1.0)
        self.assertGreater(term_map["hutan"]["score"], 0.0)

    def test_save_and_delete_document_index(self):
        """Should persist index rows in MariaDB and retrieve statistics."""
        tokens = ["hutan", "lindung", "iklim", "lestari"]
        saved_count = save_document_index(self.doc_id, tokens)
        self.assertEqual(saved_count, 4)

        # Verify stats
        stats = get_document_index_stats(self.doc_id)
        self.assertEqual(stats["total_terms"], 4)
        self.assertGreater(stats["max_score"], 0)
        self.assertEqual(len(stats["top_terms"]), 4)

        # Delete index
        deleted = delete_document_index(self.doc_id)
        self.assertEqual(deleted, 4)

        stats_after = get_document_index_stats(self.doc_id)
        self.assertEqual(stats_after["total_terms"], 0)


if __name__ == "__main__":
    unittest.main()
