import logging
import math
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.config import UPLOAD_DIR, NO_TEXT_EXTENSIONS
from app.db import get_db_cursor
from app.extractor import extract_text_from_file
from app.indexer import delete_document_index, save_document_index
from app.preprocessor import preprocess_text

logger = logging.getLogger("search_service.pipeline")


def resolve_file_path(relative_or_absolute_path: str) -> Path:
    """
    Resolves relative database file_path to absolute filesystem Path.
    If the path is already absolute, resolves it directly.
    """
    p = Path(relative_or_absolute_path)
    if p.is_absolute():
        return p.resolve()
    return (UPLOAD_DIR / p).resolve()


def fetch_document_metadata(document_id: int) -> Optional[Dict[str, Any]]:
    """Fetches document metadata row and associated tags from database."""
    with get_db_cursor(dict_cursor=True, commit=False) as (cursor, _):
        cursor.execute(
            """
            SELECT *
            FROM documents
            WHERE document_id = %s
            """,
            (document_id,),
        )
        doc = cursor.fetchone()
        if not doc:
            return None

        # Fetch tags
        cursor.execute(
            """
            SELECT t.tag_name
            FROM tags t
            JOIN document_tags dt ON t.tag_id = dt.tag_id
            WHERE dt.document_id = %s
            """,
            (document_id,),
        )
        tag_rows = cursor.fetchall() or []
        doc["tags"] = [r["tag_name"] for r in tag_rows]
        return doc


def update_document_index_status(document_id: int, status: str) -> bool:
    """Updates `documents.index_status` in database."""
    with get_db_cursor(dict_cursor=True, commit=True) as (cursor, _):
        cursor.execute(
            """
            UPDATE documents
            SET index_status = %s
            WHERE document_id = %s
            """,
            (status, document_id),
        )
        return cursor.rowcount > 0


def process_document(document_id: int) -> Dict[str, Any]:
    """
    Executes the text extraction and indexing pipeline for a specific document:
      1. Loads document metadata & tags from MariaDB.
      2. Handles explicit non-text formats (XLSX, PPTX) -> 'no_text'.
      3. Extracts text from PDF, DOCX, or CSV file.
      4. If unreadable/corrupt/missing -> updates status to 'failed'.
      5. If scanned or empty without text -> updates status to 'no_text'.
      6. Preprocesses text with PySastrawi (cleaning, stopword removal, stemming).
      7. Computes TF-IDF and persists entries into `document_index`.
      8. Updates `documents.index_status` to 'indexed'.
    """
    doc = fetch_document_metadata(document_id)
    if not doc:
        logger.warning("[PIPELINE] Dokumen ID %d tidak ditemukan di database", document_id)
        return {
            "success": False,
            "document_id": document_id,
            "index_status": "not_found",
            "error": f"Dokumen dengan ID {document_id} tidak ditemukan.",
        }

    source_type = doc.get("source_type") or "file"
    file_path_str = doc.get("file_path")

    # Step A0: Google Drive / external documents without local physical file
    if source_type == "google_drive" or not file_path_str:
        delete_document_index(document_id)
        update_document_index_status(document_id, "no_text")
        logger.info(
            "[PIPELINE] Dokumen %d bersumber google_drive / tanpa berkas fisik ditetapkan sebagai no_text",
            document_id,
        )
        return {
            "success": True,
            "document_id": document_id,
            "index_status": "no_text",
            "terms_count": 0,
            "message": "Dokumen Google Drive tidak diindeks teks fisik.",
        }

    ext = Path(file_path_str).suffix.lower()

    # Step A: Explicit no_text formats per project specification
    if ext in NO_TEXT_EXTENSIONS:
        delete_document_index(document_id)
        update_document_index_status(document_id, "no_text")
        logger.info(
            "[PIPELINE] Dokumen %d dengan format %s ditetapkan sebagai no_text",
            document_id,
            ext,
        )
        return {
            "success": True,
            "document_id": document_id,
            "index_status": "no_text",
            "terms_count": 0,
            "message": f"Berkas dengan format {ext} tidak diindeks teks.",
        }

    # Step B: Resolve physical file path
    resolved_path = resolve_file_path(file_path_str)

    # Step C: Extract text from file
    extraction = extract_text_from_file(resolved_path, doc.get("file_type"))

    if extraction.status == "failed":
        delete_document_index(document_id)
        update_document_index_status(document_id, "failed")
        logger.warning(
            "[PIPELINE] Ekstraksi dokumen %d gagal: %s",
            document_id,
            extraction.error_message,
        )
        return {
            "success": False,
            "document_id": document_id,
            "index_status": "failed",
            "terms_count": 0,
            "error": extraction.error_message or "Gagal mengekstrak teks dari berkas.",
        }

    if extraction.status == "no_text":
        delete_document_index(document_id)
        update_document_index_status(document_id, "no_text")
        logger.info(
            "[PIPELINE] Dokumen %d tidak memiliki lapisan teks yang dapat diekstrak (no_text)",
            document_id,
        )
        return {
            "success": True,
            "document_id": document_id,
            "index_status": "no_text",
            "terms_count": 0,
            "message": "Berkas tidak memiliki lapisan teks yang dapat diekstrak.",
        }

    # Step D: Combine metadata with extracted content
    metadata_elements = [doc.get("title") or ""]
    if doc.get("description"):
        metadata_elements.append(doc["description"])
    if doc.get("tags"):
        metadata_elements.append(" ".join(doc["tags"]))

    combined_text = "\n".join(metadata_elements) + "\n" + extraction.text

    # Step E: Preprocessing with PySastrawi
    tokens = preprocess_text(combined_text)

    if not tokens:
        delete_document_index(document_id)
        update_document_index_status(document_id, "no_text")
        logger.info(
            "[PIPELINE] Hasil pra-pemrosesan teks dokumen %d menghasilkan 0 token (no_text)",
            document_id,
        )
        return {
            "success": True,
            "document_id": document_id,
            "index_status": "no_text",
            "terms_count": 0,
            "message": "Tidak ada token kata yang memenuhi kriteria pengindeksan.",
        }

    # Step F: TF-IDF Calculation & Index Persistence
    try:
        terms_count = save_document_index(document_id, tokens)
        update_document_index_status(document_id, "indexed")
        logger.info(
            "[PIPELINE] Berhasil mengindeks dokumen %d (%d term terindeks)",
            document_id,
            terms_count,
        )
        return {
            "success": True,
            "document_id": document_id,
            "index_status": "indexed",
            "terms_count": terms_count,
            "char_count": extraction.char_count,
        }
    except Exception as exc:
        logger.exception(
            "[PIPELINE] Terjadi kesalahan saat menyimpan indeks dokumen %d: %s",
            document_id,
            type(exc).__name__,
        )
        delete_document_index(document_id)
        update_document_index_status(document_id, "failed")
        return {
            "success": False,
            "document_id": document_id,
            "index_status": "failed",
            "terms_count": 0,
            "error": "Gagal menyimpan entri indeks ke basis data.",
        }


def process_pending_documents() -> List[Dict[str, Any]]:
    """Finds all documents with index_status='pending' and processes them."""
    with get_db_cursor(dict_cursor=True, commit=False) as (cursor, _):
        cursor.execute(
            """
            SELECT document_id
            FROM documents
            WHERE index_status = 'pending'
            ORDER BY document_id ASC
            """
        )
        rows = cursor.fetchall() or []

    results = []
    for row in rows:
        doc_id = row["document_id"]
        res = process_document(doc_id)
        results.append(res)
    return results


def remove_document_index(document_id: int) -> Dict[str, Any]:
    """Removes index entries for document."""
    deleted_count = delete_document_index(document_id)
    return {
        "success": True,
        "document_id": document_id,
        "deleted_terms": deleted_count,
    }


def reindex_corpus(module: Optional[str] = None) -> Dict[str, Any]:
    """
    Executes a controlled, full-corpus reindex to rebalance IDF weights across documents (Decision 2).
    - True global collection scope: N and DF(t) are computed across the entire repository collection.
    - If `module` is specified, updates document_index for documents within that module using consistent global IDF.
    - If `module` is None, updates document_index for all documents in the repository.
    """
    with get_db_cursor(dict_cursor=True, commit=False) as (cursor, _):
        cursor.execute("SELECT document_id, module FROM documents ORDER BY document_id ASC")
        rows = cursor.fetchall() or []

    if not rows:
        return {
            "success": True,
            "total_processed": 0,
            "reindexed_documents": 0,
            "total_terms_indexed": 0,
            "message": "Tidak ada dokumen di database untuk diindeks ulang.",
        }

    all_doc_ids = [r["document_id"] for r in rows]
    target_doc_ids = set(
        [r["document_id"] for r in rows if (module is None or r["module"] == module)]
    )

    # Step 1: Collect tokens for extractable documents across global corpus
    doc_tokens: Dict[int, List[str]] = {}
    skipped_count = 0

    for did in all_doc_ids:
        doc = fetch_document_metadata(did)
        if not doc:
            continue

        source_type = doc.get("source_type") or "file"
        file_path_str = doc.get("file_path")

        # Guard: External cloud documents (Google Drive) or records without a physical file
        if source_type == "google_drive" or not file_path_str:
            if did in target_doc_ids:
                delete_document_index(did)
                update_document_index_status(did, "no_text")
            skipped_count += 1
            continue

        ext = Path(file_path_str).suffix.lower()
        if ext in NO_TEXT_EXTENSIONS:
            if did in target_doc_ids:
                delete_document_index(did)
                update_document_index_status(did, "no_text")
            skipped_count += 1
            continue

        resolved = resolve_file_path(file_path_str)
        extraction = extract_text_from_file(resolved, doc.get("file_type"))

        if extraction.status != "extracted" or not extraction.text:
            if did in target_doc_ids:
                delete_document_index(did)
                status = "failed" if extraction.status == "failed" else "no_text"
                update_document_index_status(did, status)
            skipped_count += 1
            continue

        # Combine text and preprocess
        meta_parts = [doc["title"] or ""]
        if doc.get("description"):
            meta_parts.append(doc["description"])
        if doc.get("tags"):
            meta_parts.append(" ".join(doc["tags"]))
        full_text = "\n".join(meta_parts) + "\n" + extraction.text

        tokens = preprocess_text(full_text)
        if not tokens:
            if did in target_doc_ids:
                delete_document_index(did)
                update_document_index_status(did, "no_text")
            skipped_count += 1
            continue

        doc_tokens[did] = tokens

    # Step 2: Calculate Global Corpus Document Frequencies across ALL extractable documents
    total_global_docs = len(doc_tokens)
    if total_global_docs == 0:
        return {
            "success": True,
            "total_processed": len(all_doc_ids),
            "reindexed_documents": 0,
            "total_terms_indexed": 0,
            "message": "Semua dokumen berstatus no_text atau gagal diekstrak.",
        }

    global_df: Dict[str, int] = {}
    for did, tokens in doc_tokens.items():
        for term in set(tokens):
            global_df[term] = global_df.get(term, 0) + 1

    # Step 3: Write balanced TF-IDF indices for the target documents
    reindexed_count = 0
    total_terms_written = 0

    with get_db_cursor(dict_cursor=True, commit=True) as (cursor, _):
        for did, tokens in doc_tokens.items():
            if did not in target_doc_ids:
                continue

            cursor.execute("DELETE FROM document_index WHERE document_id = %s", (did,))

            term_counts = Counter(tokens)
            n_tokens = len(tokens)
            rows_to_insert = []

            for term, count in term_counts.items():
                tf = count / n_tokens
                df_val = global_df.get(term, 1)
                # Global consistent IDF
                idf = math.log((total_global_docs + 1) / (df_val + 1)) + 1.0
                score = tf * idf
                term_clean = term[:255]

                rows_to_insert.append((
                    did,
                    term_clean,
                    round(tf, 6),
                    round(idf, 6),
                    round(score, 6),
                ))

            if rows_to_insert:
                cursor.executemany(
                    """
                    INSERT INTO document_index (document_id, term, tf, idf, tf_idf_score)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    rows_to_insert,
                )
                total_terms_written += len(rows_to_insert)

            cursor.execute("UPDATE documents SET index_status = 'indexed' WHERE document_id = %s", (did,))
            reindexed_count += 1

    logger.info(
        "[PIPELINE][REINDEX_CORPUS] Sukses mengindeks ulang %d dokumen target (%d term) dengan N_global=%d",
        reindexed_count,
        total_terms_written,
        total_global_docs,
    )

    return {
        "success": True,
        "total_processed": len(target_doc_ids),
        "reindexed_documents": reindexed_count,
        "total_terms_indexed": total_terms_written,
        "global_corpus_size": total_global_docs,
    }

