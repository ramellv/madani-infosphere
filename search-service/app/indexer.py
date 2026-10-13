import math
from collections import Counter
from typing import Dict, List, Tuple
from app.db import get_db_cursor


def compute_tf_idf_for_document(
    document_id: int,
    tokens: List[str],
    cursor
) -> List[Tuple[int, str, float, float, float]]:
    """
    Calculates TF, IDF, and TF-IDF scores for the provided document tokens.
    Returns a list of tuples formatted for insertion into `document_index`:
      (document_id, term, tf, idf, tf_idf_score)
    """
    if not tokens:
        return []

    total_tokens = len(tokens)
    term_counts = Counter(tokens)
    unique_terms = list(term_counts.keys())

    # 1. Total other indexed documents in system
    cursor.execute(
        "SELECT COUNT(DISTINCT document_id) AS total FROM documents WHERE index_status = 'indexed' AND document_id != %s",
        (document_id,),
    )
    row = cursor.fetchone()
    other_docs_count = (row["total"] if isinstance(row, dict) else row[0]) or 0
    total_docs = other_docs_count + 1

    # 2. Batch query document frequency (DF) for each term in other documents
    df_map: Dict[str, int] = {term: 0 for term in unique_terms}

    # Query in chunks of 500 terms if document has many unique terms
    chunk_size = 500
    for i in range(0, len(unique_terms), chunk_size):
        chunk = unique_terms[i : i + chunk_size]
        placeholders = ", ".join(["%s"] * len(chunk))
        query = f"""
            SELECT term, COUNT(DISTINCT document_id) AS df
            FROM document_index
            WHERE term IN ({placeholders}) AND document_id != %s
            GROUP BY term
        """
        cursor.execute(query, (*chunk, document_id))
        rows = cursor.fetchall()
        for r in rows:
            term_name = r["term"] if isinstance(r, dict) else r[0]
            df_val = r["df"] if isinstance(r, dict) else r[1]
            df_map[term_name] = df_val

    # 3. Calculate scores
    index_rows: List[Tuple[int, str, float, float, float]] = []
    for term, count in term_counts.items():
        # Term Frequency: relative term frequency in document
        tf = count / total_tokens

        # Inverse Document Frequency with standard smoothing
        df = df_map.get(term, 0) + 1
        idf = math.log((total_docs + 1) / (df + 1)) + 1.0

        # Final TF-IDF score
        score = tf * idf

        # Safe truncation to 255 chars as per schema
        term_clean = term[:255]
        index_rows.append(
            (
                document_id,
                term_clean,
                round(tf, 6),
                round(idf, 6),
                round(score, 6),
            )
        )

    return index_rows


def save_document_index(document_id: int, tokens: List[str]) -> int:
    """
    Computes and writes index records into `document_index` inside a transaction.
    Existing index entries for `document_id` are removed first.
    Returns the number of indexed unique terms.
    """
    with get_db_cursor(dict_cursor=True, commit=True) as (cursor, _):
        # Clear previous index entries for this document
        cursor.execute("DELETE FROM document_index WHERE document_id = %s", (document_id,))

        if not tokens:
            return 0

        rows = compute_tf_idf_for_document(document_id, tokens, cursor)
        if not rows:
            return 0

        insert_query = """
            INSERT INTO document_index (document_id, term, tf, idf, tf_idf_score)
            VALUES (%s, %s, %s, %s, %s)
        """
        cursor.executemany(insert_query, rows)
        return len(rows)


def delete_document_index(document_id: int) -> int:
    """
    Deletes all index rows for the specified document ID.
    Returns number of deleted rows.
    """
    with get_db_cursor(dict_cursor=True, commit=True) as (cursor, _):
        cursor.execute("DELETE FROM document_index WHERE document_id = %s", (document_id,))
        return cursor.rowcount


def get_document_index_stats(document_id: int) -> dict:
    """Retrieves summary stats for a document's index."""
    with get_db_cursor(dict_cursor=True, commit=False) as (cursor, _):
        cursor.execute(
            """
            SELECT COUNT(*) AS total_terms,
                   COALESCE(MAX(tf_idf_score), 0) AS max_score
            FROM document_index
            WHERE document_id = %s
            """,
            (document_id,),
        )
        summary = cursor.fetchone() or {"total_terms": 0, "max_score": 0}

        cursor.execute(
            """
            SELECT term, tf, idf, tf_idf_score
            FROM document_index
            WHERE document_id = %s
            ORDER BY tf_idf_score DESC
            LIMIT 10
            """,
            (document_id,),
        )
        top_terms = cursor.fetchall() or []

        return {
            "document_id": document_id,
            "total_terms": summary["total_terms"],
            "max_score": float(summary["max_score"]),
            "top_terms": top_terms,
        }
