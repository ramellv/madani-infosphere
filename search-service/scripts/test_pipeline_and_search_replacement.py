import os
import sys
import shutil
import tempfile
from pathlib import Path

# Add search-service root to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

# Force test environment
os.environ["ENVIRONMENT"] = "test"
os.environ["DB_NAME"] = "madani_infosphere_revision2_test"

from app.utils.safety import assert_test_database_isolated
from app.db import get_db_cursor
from app.pipeline import process_document, remove_document_index
from app.searcher import search_documents
from app.config import UPLOAD_DIR
import pymupdf

def run_test():
    print("==================================================================")
    print("TEST: Search Service Indexing & Search on Replaced Document")
    print("==================================================================")
    
    assert_test_database_isolated()
    print("[PASS] Verified connected to isolated test DB: madani_infosphere_revision2_test")

    # 1. Setup isolated document
    year_folder = Path(UPLOAD_DIR) / "documents" / "2026"
    year_folder.mkdir(parents=True, exist_ok=True)

    file1_name = f"test_doc_file1_{os.getpid()}.pdf"
    file1_path = year_folder / file1_name
    file1_rel = f"documents/2026/{file1_name}"

    # Generate PDF 1 with unique keyword 'khatulistiwa'
    doc1 = pymupdf.open()
    p1 = doc1.new_page()
    p1.insert_text((50, 50), "Kebijakan Gambut Madani konservasi rawa khatulistiwa pedalaman.")
    doc1.save(str(file1_path))
    doc1.close()

    doc_id = None
    try:
        with get_db_cursor(commit=True) as (cur, _):
            cur.execute(
                """
                INSERT INTO documents (
                    title, module, section_id, category_id, year, source_type,
                    file_path, file_name, file_size, file_type, index_status, user_id
                ) VALUES (
                    'Uji Pencarian Indexing', 'program', 1, 1, 2026, 'file',
                    %s, %s, %s, 'application/pdf', 'pending', 1
                )
                """,
                (file1_rel, file1_name, file1_path.stat().st_size)
            )
            doc_id = cur.lastrowid

        print(f"  Created test doc {doc_id} with file 1")

        # 2. Process indexing file 1
        res1 = process_document(doc_id)
        assert res1["success"] is True, f"Indexing file 1 failed: {res1}"
        assert res1["index_status"] == "indexed", f"Index status not indexed: {res1}"
        print("  [PASS] Indexing file 1 success, index_status = 'indexed'")

        # 3. Search for keyword 'khatulistiwa'
        s1 = search_documents(query="khatulistiwa")
        found_old = any(d["document_id"] == doc_id for d in s1["items"])
        assert found_old, f"Query 'khatulistiwa' did not find document {doc_id}!"
        print("  [PASS] Search for file 1 content ('khatulistiwa') found document")

        # 4. Replace file with File 2 (containing keyword 'sawit' and no 'khatulistiwa')
        file2_name = f"test_doc_file2_{os.getpid()}.pdf"
        file2_path = year_folder / file2_name
        file2_rel = f"documents/2026/{file2_name}"

        doc2 = pymupdf.open()
        p2 = doc2.new_page()
        p2.insert_text((50, 50), "Bioenergi Madani transisi kelapa sawit pesisir nusantara.")
        doc2.save(str(file2_path))
        doc2.close()

        # Update document record to point to File 2
        with get_db_cursor(commit=True) as (cur, _):
            cur.execute(
                """
                UPDATE documents
                SET file_path = %s, file_name = %s, file_size = %s, index_status = 'pending'
                WHERE document_id = %s
                """,
                (file2_rel, file2_name, file2_path.stat().st_size, doc_id)
            )

        # 5. Process indexing file 2 (In-Place Reindex)
        res2 = process_document(doc_id)
        assert res2["success"] is True, f"Indexing file 2 failed: {res2}"
        assert res2["index_status"] == "indexed", f"Index status not indexed: {res2}"
        print("  [PASS] Indexing file 2 success, index_status = 'indexed'")

        # 6. Search for keyword 'sawit'
        s2 = search_documents(query="sawit")
        found_new = any(d["document_id"] == doc_id for d in s2["items"])
        assert found_new, f"Query 'sawit' did not find document {doc_id}!"
        print("  [PASS] Search for file 2 content ('sawit') found document")

        # 7. Search for keyword 'khatulistiwa' must NOT find document anymore
        s3 = search_documents(query="khatulistiwa")
        found_old_after = any(d["document_id"] == doc_id for d in s3["items"])
        assert not found_old_after, f"Old keyword 'khatulistiwa' still matched document {doc_id} after replacement!"
        print("  [PASS] Old keyword 'khatulistiwa' no longer matches document (old index terms completely purged)")

        print("\nALL SEARCH SERVICE REPLACEMENT & INDEXING TESTS PASSED!")

    finally:
        # Cleanup
        if doc_id:
            remove_document_index(doc_id)
            with get_db_cursor(commit=True) as (cur, _):
                cur.execute("DELETE FROM documents WHERE document_id = %s", (doc_id,))
        if file1_path.exists():
            file1_path.unlink()
        if 'file2_path' in locals() and file2_path.exists():
            file2_path.unlink()

if __name__ == "__main__":
    run_test()
