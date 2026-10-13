import shutil
import tempfile
import unittest
from pathlib import Path

import pymupdf

from app.db import get_db_cursor
from app.main import (
    ReindexCorpusRequest,
    SearchRequest,
    search_documents_get,
    search_documents_post,
    trigger_reindex_corpus,
)
from app.pipeline import process_document, reindex_corpus, remove_document_index
from app.preprocessor import is_english_word, preprocess_text
from app.searcher import search_documents


class TestModule3BSearcher(unittest.TestCase):
    """
    Test suite for Module 3B — TF-IDF and Cosine Similarity Document Search Engine.
    Covers the 12 mandatory test scenarios specified in the Module 3B requirements.
    """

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
        self.test_dir = tempfile.mkdtemp(prefix="madani_search_test_")
        self.created_doc_ids = []

    def tearDown(self):
        # Clean up database records created during testing
        if self.created_doc_ids:
            with get_db_cursor(commit=True) as (cur, _):
                placeholders = ", ".join(["%s"] * len(self.created_doc_ids))
                cur.execute(
                    f"DELETE FROM document_tags WHERE document_id IN ({placeholders})",
                    tuple(self.created_doc_ids),
                )
                cur.execute(
                    f"DELETE FROM document_index WHERE document_id IN ({placeholders})",
                    tuple(self.created_doc_ids),
                )
                cur.execute(
                    f"DELETE FROM documents WHERE document_id IN ({placeholders})",
                    tuple(self.created_doc_ids),
                )
        shutil.rmtree(self.test_dir, ignore_errors=True)

    def _create_and_index_doc(
        self,
        file_name: str,
        text_content: str,
        title: str = "Dokumen Uji Pencarian",
        description: str = "Deskripsi uji pencarian",
        module: str = "program",
        year: int = 2026,
        category_id: int = None,
        section_id: int = None,
        index_status: str = "pending",
        tags: list = None,
    ) -> int:
        cat_id = category_id or self.category_id
        sec_id = section_id or self.section_id
        pdf_path = Path(self.test_dir) / file_name

        if text_content is not None:
            doc = pymupdf.open()
            page = doc.new_page()
            page.insert_text((50, 50), text_content)
            doc.save(str(pdf_path))
            doc.close()
            actual_path = str(pdf_path)
            file_type = "application/pdf"
        else:
            # File without text or placeholder
            actual_path = str(pdf_path)
            file_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            with open(actual_path, "wb") as f:
                f.write(b"PK\x03\x04test_empty_binary_file")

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
                    sec_id,
                    cat_id,
                    title,
                    description,
                    actual_path,
                    file_name,
                    file_type,
                    1024,
                    index_status,
                    module,
                    year,
                ),
            )
            doc_id = cur.lastrowid
            self.created_doc_ids.append(doc_id)

            if tags:
                for tag_name in tags:
                    cur.execute("INSERT IGNORE INTO tags (tag_name) VALUES (%s)", (tag_name,))
                    cur.execute("SELECT tag_id FROM tags WHERE tag_name = %s", (tag_name,))
                    tag_id = cur.fetchone()["tag_id"]
                    cur.execute(
                        "INSERT IGNORE INTO document_tags (document_id, tag_id) VALUES (%s, %s)",
                        (doc_id, tag_id),
                    )

        if text_content is not None and index_status == "pending":
            process_document(doc_id)

        return doc_id

    # 1. Exact match and multi-word queries
    def test_1_exact_match_and_multi_word_query(self):
        doc1 = self._create_and_index_doc(
            "doc_exact.pdf",
            "Kebijakan restorasi lahan gambut berkelanjutan di Kalimantan Barat.",
            title="Laporan Restorasi Lahan Gambut",
        )

        # Single word query
        res1 = search_documents(query="gambut")
        self.assertGreater(res1["pagination"]["total"], 0)
        found_ids = [d["document_id"] for d in res1["items"]]
        self.assertIn(doc1, found_ids)
        top_doc = next(d for d in res1["items"] if d["document_id"] == doc1)
        self.assertGreater(top_doc["similarity_score"], 0)
        self.assertGreater(top_doc["content_score"], 0)

        # Multi-word query
        res2 = search_documents(query="restorasi gambut kalimantan")
        found_ids_2 = [d["document_id"] for d in res2["items"]]
        self.assertIn(doc1, found_ids_2)
        match_item = next(d for d in res2["items"] if d["document_id"] == doc1)
        self.assertGreaterEqual(len(match_item["matched_terms"]), 2)

    # 2. Indonesian morphological variations (stemming)
    def test_2_indonesian_morphological_variations(self):
        doc_stem = self._create_and_index_doc(
            "doc_stem.pdf",
            "Pemerintah melakukan pengawasan ketat terhadap deforestasi hutan.",
            title="Sistem Pengawasan Hutan",
        )

        # Query with different Indonesian affixes: "mengawasi" or "diawasi" (root: awas)
        res_affix = search_documents(query="diawasi")
        found_ids = [d["document_id"] for d in res_affix["items"]]
        self.assertIn(
            doc_stem,
            found_ids,
            "Query 'diawasi' should match document containing 'pengawasan' via Sastrawi stemming",
        )

    # 3. English queries, stopword stripping, and uncorrupted vocabulary
    def test_3_english_queries_and_stopwords(self):
        # Verify is_english_word helper
        self.assertTrue(is_english_word("climate"))
        self.assertTrue(is_english_word("governance"))
        self.assertFalse(is_english_word("pengawasan"))

        doc_en = self._create_and_index_doc(
            "doc_en.pdf",
            "Climate change policy, governance and biodiversity protection in tropical forests.",
            title="Global Climate Change Governance",
        )

        # English stopwords like 'and', 'the', 'in' should be removed
        tokens = preprocess_text("Climate change and policy in forests")
        self.assertNotIn("and", tokens)
        self.assertNotIn("in", tokens)
        self.assertIn("climate", tokens)

        # Search should match English tokens accurately
        res_en = search_documents(query="climate change governance")
        found_ids = [d["document_id"] for d in res_en["items"]]
        self.assertIn(doc_en, found_ids)

    # 4. Cosine similarity ranking comparison
    def test_4_cosine_similarity_ranking_comparison(self):
        # Doc High: heavily focused on 'sawit'
        doc_high = self._create_and_index_doc(
            "doc_high.pdf",
            "Kelapa sawit. Industri sawit nasional. Perkebunan sawit dan rantai pasok sawit.",
            title="Analisis Rantai Pasok Sawit",
        )
        # Doc Low: mentions 'sawit' once in a broad context
        doc_low = self._create_and_index_doc(
            "doc_low.pdf",
            "Pembangunan infrastruktur jalan, jembatan, bandara, serta komoditas sawit di daerah.",
            title="Pembangunan Infrastruktur",
        )

        res = search_documents(query="sawit")
        items = res["items"]
        high_item = next((d for d in items if d["document_id"] == doc_high), None)
        low_item = next((d for d in items if d["document_id"] == doc_low), None)

        self.assertIsNotNone(high_item)
        self.assertIsNotNone(low_item)
        # Doc High must rank higher than Doc Low
        self.assertGreater(
            high_item["similarity_score"],
            low_item["similarity_score"],
            "Doc with higher TF-IDF density of query term must have a higher cosine similarity score",
        )
        # Score must be bounded between 0 and 1.0
        self.assertLessEqual(high_item["similarity_score"], 1.0)
        self.assertGreater(high_item["similarity_score"], 0.0)

    # 5. Short and long documents with term matches (Euclidean norm behavior)
    def test_5_document_length_normalization(self):
        doc_short = self._create_and_index_doc(
            "doc_short.pdf",
            "Konservasi ekosistem mangrove pesisir.",
            title="Mangrove Pesisir",
        )
        # Long document with many unrelated words
        unrelated = " ".join(["kata_netral_" + str(i) for i in range(150)])
        doc_long = self._create_and_index_doc(
            "doc_long.pdf",
            f"Konservasi ekosistem mangrove pesisir. {unrelated}",
            title="Laporan Panjang Komprehensif",
        )

        res = search_documents(query="mangrove pesisir")
        short_res = next((d for d in res["items"] if d["document_id"] == doc_short), None)
        long_res = next((d for d in res["items"] if d["document_id"] == doc_long), None)

        self.assertIsNotNone(short_res)
        self.assertIsNotNone(long_res)
        # Short focused document should have higher or equal cosine similarity due to Euclidean length norm
        self.assertGreaterEqual(short_res["similarity_score"], long_res["similarity_score"])

    # 6. no_text documents matched via metadata
    def test_6_no_text_document_metadata_match(self):
        # Create doc marked 'no_text' with tags
        doc_no_text = self._create_and_index_doc(
            "emisi_matrix.xlsx",
            text_content=None,
            title="Matriks Perhitungan Emisi GRK",
            description="Tabel kalkulasi emisi gas rumah kaca sektor kehutanan",
            index_status="no_text",
            tags=["emisi", "gas_rumah_kaca"],
        )

        res = search_documents(query="perhitungan emisi")
        found_ids = [d["document_id"] for d in res["items"]]
        self.assertIn(doc_no_text, found_ids)

        item = next(d for d in res["items"] if d["document_id"] == doc_no_text)
        self.assertEqual(item["index_status"], "no_text")
        self.assertEqual(item["content_score"], 0.0)
        self.assertGreater(item["metadata_score"], 0.0)
        self.assertEqual(item["similarity_score"], item["metadata_score"])
        self.assertEqual(item["match_type"], "metadata")

    # 7. Empty queries and queries containing only stopwords
    def test_7_empty_and_stopword_only_queries(self):
        # Empty query
        res_empty = search_documents(query="")
        self.assertEqual(res_empty["pagination"]["total"], 0)
        self.assertEqual(len(res_empty["items"]), 0)

        # Whitespace query
        res_ws = search_documents(query="   ")
        self.assertEqual(res_ws["pagination"]["total"], 0)

        # Stopword only query: 'dan', 'yang', 'di', 'ke'
        res_stop = search_documents(query="dan yang di ke dari")
        self.assertEqual(res_stop["pagination"]["total"], 0)
        self.assertEqual(len(res_stop["items"]), 0)

    # 8. Filter module, section, category, and year
    def test_8_filter_module_section_category_year(self):
        # Doc in module 'program', year 2025
        doc_prog = self._create_and_index_doc(
            "doc_prog.pdf",
            "Materi lokakarya transisi energi terbarukan.",
            title="Lokakarya Energi",
            module="program",
            year=2025,
        )
        # Doc in module 'sop', year 2026
        doc_sop = self._create_and_index_doc(
            "doc_sop.pdf",
            "Prosedur operasi standar transisi energi terbarukan.",
            title="SOP Transisi Energi",
            module="sop",
            year=2026,
        )

        # Filter by module='program'
        res_prog = search_documents(query="transisi energi", module="program")
        ids_prog = [d["document_id"] for d in res_prog["items"]]
        self.assertIn(doc_prog, ids_prog)
        self.assertNotIn(doc_sop, ids_prog)

        # Filter by year=2026
        res_2026 = search_documents(query="transisi energi", year=2026)
        ids_2026 = [d["document_id"] for d in res_2026["items"]]
        self.assertIn(doc_sop, ids_2026)
        self.assertNotIn(doc_prog, ids_2026)

        # Filter by non-existent year
        res_none = search_documents(query="transisi energi", year=1990)
        self.assertEqual(res_none["pagination"]["total"], 0)

    # 9. Pagination after ranking and deterministic ordering
    def test_9_pagination_and_deterministic_ordering(self):
        docs = []
        for i in range(5):
            d = self._create_and_index_doc(
                f"doc_page_{i}.pdf",
                f"Dokumentasi riset bioekonomi sirkular versi {i}.",
                title=f"Riset Bioekonomi {i}",
            )
            docs.append(d)

        # Page 1, limit 2
        p1 = search_documents(query="riset bioekonomi", page=1, limit=2)
        self.assertEqual(len(p1["items"]), 2)
        ids_p1 = [d["document_id"] for d in p1["items"]]

        # Page 2, limit 2
        p2 = search_documents(query="riset bioekonomi", page=2, limit=2)
        self.assertEqual(len(p2["items"]), 2)
        ids_p2 = [d["document_id"] for d in p2["items"]]

        # Ensure no overlap between page 1 and page 2
        overlap = set(ids_p1).intersection(set(ids_p2))
        self.assertEqual(len(overlap), 0, "Pagination pages must be disjoint")

        # Total items should be consistent
        self.assertEqual(p1["pagination"]["total"], p2["pagination"]["total"])
        self.assertGreaterEqual(p1["pagination"]["total"], 5)

    # 10. Reindex consistency and document deletion handling
    def test_10_reindex_consistency_and_deletion(self):
        doc_del = self._create_and_index_doc(
            "doc_del.pdf",
            "Perlindungan flora fauna langka endemik Papua.",
            title="Konservasi Endemik Papua",
        )

        # Before removal, doc is searchable
        res_before = search_documents(query="endemik papua")
        self.assertIn(doc_del, [d["document_id"] for d in res_before["items"]])

        # Remove index
        remove_document_index(doc_del)

        # After removal, content index is gone
        res_after = search_documents(query="fauna langka")
        self.assertNotIn(doc_del, [d["document_id"] for d in res_after["items"]])

        # Test controlled corpus reindex
        reindex_res = reindex_corpus(module="program")
        self.assertIn("reindexed_documents", reindex_res)
        self.assertGreaterEqual(reindex_res["reindexed_documents"], 0)

    # 11. Input validation and edge cases
    def test_11_input_validation_and_sanitization(self):
        # SQL injection attempt string in query
        sql_injection = "' OR '1'='1' --"
        res_sql = search_documents(query=sql_injection)
        self.assertIsInstance(res_sql["items"], list)

        # Punctuation only query
        res_punct = search_documents(query="!@#$%^&*()_+{}[]:;<>?")
        self.assertEqual(res_punct["pagination"]["total"], 0)

        # Page clamp: page <= 0 should default safely to 1, limit 0 clamped to 1
        res_clamp = search_documents(query="test", page=-5, limit=0)
        self.assertEqual(res_clamp["pagination"]["page"], 1)
        self.assertEqual(res_clamp["pagination"]["limit"], 1)

    # 12. Integration with FastAPI search endpoints
    def test_12_fastapi_endpoints_integration(self):
        doc_api = self._create_and_index_doc(
            "doc_api.pdf",
            "Integrasi REST API microservice pencarian madani infosphere.",
            title="Integrasi Microservice API",
        )

        # Test GET search endpoint
        get_res = search_documents_get(query="microservice pencarian")
        self.assertEqual(get_res["data"]["pagination"]["page"], 1)
        self.assertIn(doc_api, [d["document_id"] for d in get_res["data"]["items"]])

        # Test POST search endpoint
        post_req = SearchRequest(query="microservice pencarian", page=1, limit=5)
        post_res = search_documents_post(post_req)
        self.assertEqual(post_res["data"]["pagination"]["page"], 1)
        self.assertIn(doc_api, [d["document_id"] for d in post_res["data"]["items"]])

        # Test POST reindex-corpus endpoint
        reindex_req = ReindexCorpusRequest(module="program")
        reindex_res = trigger_reindex_corpus(reindex_req)
        self.assertIn("reindexed_documents", reindex_res["data"])

    # 13. Regression: Query 'berkelanjutan' and 'memperbaiki' can be indexed and searched
    def test_13_berkelanjutan_and_memperbaiki_search(self):
        doc_berkelanjutan = self._create_and_index_doc(
            "doc_berkelanjutan.pdf",
            "Mendorong pembangunan ekonomi hijau dan tata kelola kelapa sawit berkelanjutan.",
            title="Kelapa Sawit Berkelanjutan",
        )
        doc_perbaikan = self._create_and_index_doc(
            "doc_perbaikan.pdf",
            "Strategi aksi untuk memperbaiki tata kelola hutan dan lahan gambut.",
            title="Perbaikan Tata Kelola",
        )

        # Search 'berkelanjutan'
        res_berkelanjutan = search_documents(query="berkelanjutan")
        found_ids_1 = [d["document_id"] for d in res_berkelanjutan["items"]]
        self.assertIn(
            doc_berkelanjutan,
            found_ids_1,
            "Query 'berkelanjutan' must match document with content 'berkelanjutan' via preserved root 'lanjut'",
        )
        match_1 = next(d for d in res_berkelanjutan["items"] if d["document_id"] == doc_berkelanjutan)
        self.assertGreater(match_1["similarity_score"], 0)
        self.assertGreater(match_1["content_score"], 0)

        # Search 'memperbaiki'
        res_memperbaiki = search_documents(query="memperbaiki")
        found_ids_2 = [d["document_id"] for d in res_memperbaiki["items"]]
        self.assertIn(
            doc_perbaikan,
            found_ids_2,
            "Query 'memperbaiki' must match document with content 'memperbaiki' via preserved root 'baik'",
        )

    # 14. Monotonicity of Hybrid Scoring: Adding metadata match must never decrease score
    def test_14_hybrid_formula_monotonicity(self):
        # Doc 1: text contains 'moratorium' but title is generic
        doc_content_only = self._create_and_index_doc(
            "doc_content_only.pdf",
            "Evaluasi efektivitas kebijakan moratorium izin pembukaan hutan primer.",
            title="Dokumen Teknis Regulasi Nasional",
        )
        # Doc 2: text contains 'moratorium' AND title contains 'moratorium'
        doc_both = self._create_and_index_doc(
            "doc_both.pdf",
            "Evaluasi efektivitas kebijakan moratorium izin pembukaan hutan primer.",
            title="Kebijakan Moratorium Hutan",
        )

        res = search_documents(query="moratorium")
        items = res["items"]
        item_content = next((d for d in items if d["document_id"] == doc_content_only), None)
        item_both = next((d for d in items if d["document_id"] == doc_both), None)

        self.assertIsNotNone(item_content)
        self.assertIsNotNone(item_both)

        # item_both has additional title match (meta_score > 0), so its similarity_score must be >= item_content
        self.assertGreaterEqual(
            item_both["similarity_score"],
            item_content["similarity_score"],
            "Document with additional metadata match must never receive a lower score than document with only content match",
        )
        self.assertEqual(item_both["match_type"], "both")

        # Mathematical verification of the Residual Headroom Boosting formula:
        # sim = content + 0.30 * meta * (1 - content)
        c = 0.85
        sim_no_meta = c
        sim_low_meta = c + 0.30 * 0.10 * (1.0 - c)
        sim_high_meta = c + 0.30 * 0.90 * (1.0 - c)
        self.assertGreater(sim_low_meta, sim_no_meta)
        self.assertGreater(sim_high_meta, sim_low_meta)
        self.assertLessEqual(sim_high_meta, 1.0)

    # 15. Global Corpus Consistency: reindex per module preserves global N scope
    def test_15_global_corpus_consistency_reindex(self):
        doc_prog = self._create_and_index_doc(
            "doc_prog_corp.pdf",
            "Dokumentasi monitoring emisi program.",
            title="Monitoring Emisi Program",
            module="program",
        )
        doc_sop = self._create_and_index_doc(
            "doc_sop_corp.pdf",
            "Dokumentasi monitoring emisi sop.",
            title="Monitoring Emisi SOP",
            module="sop",
        )

        reindex_res = reindex_corpus(module="program")
        self.assertTrue(reindex_res["success"])
        # Global corpus size must account for all documents in collection
        self.assertGreaterEqual(reindex_res["global_corpus_size"], 2)


if __name__ == "__main__":
    unittest.main()
