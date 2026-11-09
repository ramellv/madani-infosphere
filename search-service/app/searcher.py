import math
from collections import Counter
from typing import Any, Dict, List, Optional, Set

from app.db import get_db_cursor
from app.preprocessor import clean_and_tokenize, preprocess_text


def calculate_metadata_score(
    title: str,
    description: Optional[str],
    tags: List[str],
    raw_query: str,
    query_tokens: List[str],
) -> float:
    """
    Computes a normalized metadata relevance score in range [0.0, 1.0].
    Evaluates:
      - Exact title phrase match (up to 1.0)
      - Word-level overlap in title (weight up to 0.7)
      - Word-level overlap in description (weight up to 0.3)
      - Word-level overlap in tags (weight up to 0.5)
    """
    q_lower = raw_query.lower().strip()
    title_lower = (title or "").lower().strip()
    desc_lower = (description or "").lower().strip()
    tags_lower = [t.lower().strip() for t in tags]

    if not q_lower:
        return 0.0

    # 1. Exact title match bonus
    if q_lower == title_lower:
        return 1.0
    if q_lower in title_lower:
        title_bonus = 0.85
    else:
        title_bonus = 0.0

    # Words to check (both raw alphanumeric words and preprocessed tokens)
    raw_words = set(clean_and_tokenize(q_lower))
    all_check_terms = raw_words.union(set(query_tokens))
    if not all_check_terms:
        return title_bonus

    # 2. Word-level overlap in title
    title_words = set(clean_and_tokenize(title_lower))
    title_overlap = len(all_check_terms.intersection(title_words)) / len(all_check_terms)
    title_score = max(title_bonus, title_overlap * 0.7)

    # 3. Word-level overlap in description
    desc_words = set(clean_and_tokenize(desc_lower))
    desc_overlap = len(all_check_terms.intersection(desc_words)) / len(all_check_terms)
    desc_score = desc_overlap * 0.3

    # 4. Word-level overlap in tags
    tag_words = set(clean_and_tokenize(" ".join(tags_lower)))
    tag_overlap = len(all_check_terms.intersection(tag_words)) / len(all_check_terms)
    tag_score = tag_overlap * 0.5

    combined = title_score + desc_score + tag_score
    return min(1.0, round(combined, 4))


def search_documents(
    query: str,
    module: Optional[str] = None,
    section_id: Optional[int] = None,
    category_id: Optional[int] = None,
    year: Optional[int] = None,
    page: int = 1,
    limit: int = 10,
) -> Dict[str, Any]:
    """
    Hybrid Search Engine executing:
      1. Query preprocessing compatible with document preprocessing.
      2. Candidate discovery (content match & metadata match).
      3. Dynamic document vector norm calculation (Decision 1).
      4. Cosine Similarity on content vectors.
      5. Metadata relevance scoring for title, description, and tags (Decision 3).
      6. Transparent score merging separating content and metadata matches.
      7. Module, section, category, and year filtering.
      8. Deterministic ranking and pagination.
    """
    page_val = max(1, page if isinstance(page, int) else getattr(page, "default", 1))
    limit_val = min(max(1, limit if isinstance(limit, int) else getattr(limit, "default", 10)), 50)

    clean_query = (query or "").strip()
    if not clean_query:
        return {
            "items": [],
            "pagination": {
                "page": page_val,
                "limit": limit_val,
                "total": 0,
                "total_items": 0,
                "total_pages": 1,
            },
        }

    query_tokens = preprocess_text(clean_query)
    raw_query_words = clean_and_tokenize(clean_query)

    # If query has no tokens (e.g. was solely stopwords), return empty gracefully (Scenario 7)
    if not query_tokens:
        return {
            "items": [],
            "pagination": {
                "page": page_val,
                "limit": limit_val,
                "total": 0,
                "total_items": 0,
                "total_pages": 1,
            },
        }

    with get_db_cursor(dict_cursor=True, commit=False) as (cursor, _):
        # -------------------------------------------------------------
        # Step A: Build Base SQL Filter Clauses
        # -------------------------------------------------------------
        # CRITICAL (Soft Delete): Active documents only. Soft-deleted documents (deleted_at IS NOT NULL)
        # must never be discovered as candidate documents in normal search.
        filters = ["d.deleted_at IS NULL"]
        filter_params = []

        if module:
            filters.append("d.module = %s")
            filter_params.append(module)
        if section_id is not None:
            filters.append("d.section_id = %s")
            filter_params.append(section_id)
        if category_id is not None:
            filters.append("d.category_id = %s")
            filter_params.append(category_id)
        if year is not None:
            filters.append("d.year = %s")
            filter_params.append(year)

        filter_sql = ("AND " + " AND ".join(filters)) if filters else ""

        # -------------------------------------------------------------
        # Step B: Candidate Document Discovery
        # -------------------------------------------------------------
        content_candidate_ids: Set[int] = set()

        if query_tokens:
            placeholders = ", ".join(["%s"] * len(query_tokens))
            content_query = f"""
                SELECT DISTINCT di.document_id
                FROM document_index di
                JOIN documents d ON di.document_id = d.document_id
                WHERE di.term IN ({placeholders}) {filter_sql}
            """
            cursor.execute(content_query, (*query_tokens, *filter_params))
            for row in cursor.fetchall():
                content_candidate_ids.add(row["document_id"])

        # Metadata candidates (match title, description, or tags)
        metadata_candidate_ids: Set[int] = set()
        search_terms_to_match = list(set(query_tokens))

        if search_terms_to_match:
            meta_conditions = []
            meta_params = []
            for term in search_terms_to_match[:8]:  # Limit wildcards for performance
                meta_conditions.append(
                    "(d.title LIKE %s OR d.description LIKE %s OR t.tag_name LIKE %s)"
                )
                like_term = f"%{term}%"
                meta_params.extend([like_term, like_term, like_term])

            meta_or_clause = " OR ".join(meta_conditions)
            meta_sql = f"""
                SELECT DISTINCT d.document_id
                FROM documents d
                LEFT JOIN document_tags dt ON d.document_id = dt.document_id
                LEFT JOIN tags t ON dt.tag_id = t.tag_id
                WHERE ({meta_or_clause}) {filter_sql}
            """
            cursor.execute(meta_sql, (*meta_params, *filter_params))
            for row in cursor.fetchall():
                metadata_candidate_ids.add(row["document_id"])

        all_candidate_ids = list(content_candidate_ids.union(metadata_candidate_ids))

        if not all_candidate_ids:
            return {
                "items": [],
                "pagination": {
                    "page": page_val,
                    "limit": limit_val,
                    "total": 0,
                    "total_items": 0,
                    "total_pages": 1,
                },
            }

        # -------------------------------------------------------------
        # Step C: Load Candidate Metadata & Tags
        # -------------------------------------------------------------
        doc_placeholders = ", ".join(["%s"] * len(all_candidate_ids))
        docs_fetch_query = f"""
            SELECT d.*,
                   s.section_name,
                   c.category_name,
                   u.full_name AS uploader_name,
                   dv.division_name
            FROM documents d
            JOIN sections s ON d.section_id = s.section_id
            JOIN categories c ON d.category_id = c.category_id
            JOIN users u ON d.user_id = u.user_id
            JOIN divisions dv ON u.division_id = dv.division_id
            WHERE d.document_id IN ({doc_placeholders}) AND d.deleted_at IS NULL
        """
        cursor.execute(docs_fetch_query, tuple(all_candidate_ids))
        docs_map = {row["document_id"]: row for row in cursor.fetchall()}

        # Fetch tags
        tags_query = f"""
            SELECT dt.document_id, t.tag_id, t.tag_name
            FROM document_tags dt
            JOIN tags t ON dt.tag_id = t.tag_id
            WHERE dt.document_id IN ({doc_placeholders})
            ORDER BY t.tag_name ASC
        """
        cursor.execute(tags_query, tuple(all_candidate_ids))
        tags_by_doc: Dict[int, List[Dict[str, Any]]] = {did: [] for did in all_candidate_ids}
        for tr in cursor.fetchall():
            tags_by_doc[tr["document_id"]].append({
                "tag_id": tr["tag_id"],
                "tag_name": tr["tag_name"]
            })

        # -------------------------------------------------------------
        # Step D: Dynamic Document Norms & Matched Term Scores (Decision 1)
        # -------------------------------------------------------------
        # Aggregation of ALL tf_idf_scores for candidate documents to get true Euclidean norm
        doc_norms: Dict[int, float] = {did: 0.0 for did in all_candidate_ids}
        if content_candidate_ids:
            content_placeholders = ", ".join(["%s"] * len(content_candidate_ids))
            norm_query = f"""
                SELECT document_id, SUM(POW(tf_idf_score, 2)) AS norm_sq
                FROM document_index
                WHERE document_id IN ({content_placeholders})
                GROUP BY document_id
            """
            cursor.execute(norm_query, tuple(content_candidate_ids))
            for nr in cursor.fetchall():
                norm_sq = float(nr["norm_sq"] or 0.0)
                doc_norms[nr["document_id"]] = math.sqrt(norm_sq) if norm_sq > 0 else 0.0

        # Deterministic global term IDF lookup for query tokens
        term_idf_lookup: Dict[str, float] = {}
        if query_tokens:
            q_terms_ph = ", ".join(["%s"] * len(query_tokens))
            cursor.execute(
                f"""
                SELECT term, AVG(idf) AS mean_idf
                FROM document_index
                WHERE term IN ({q_terms_ph})
                GROUP BY term
                """,
                tuple(query_tokens),
            )
            for r in cursor.fetchall():
                term_idf_lookup[r["term"]] = float(r["mean_idf"])

        # Load matched term scores for candidate documents
        matched_scores: Dict[int, Dict[str, float]] = {did: {} for did in all_candidate_ids}
        if content_candidate_ids and query_tokens:
            terms_placeholders = ", ".join(["%s"] * len(query_tokens))
            content_id_placeholders = ", ".join(["%s"] * len(content_candidate_ids))
            scores_query = f"""
                SELECT document_id, term, tf_idf_score
                FROM document_index
                WHERE document_id IN ({content_id_placeholders})
                  AND term IN ({terms_placeholders})
            """
            cursor.execute(scores_query, (*content_candidate_ids, *query_tokens))
            for sr in cursor.fetchall():
                did = sr["document_id"]
                t_name = sr["term"]
                score_val = float(sr["tf_idf_score"])
                matched_scores[did][t_name] = score_val

        # -------------------------------------------------------------
        # Step E: Query Vector Calculation
        # -------------------------------------------------------------
        query_weights: Dict[str, float] = {}
        query_norm = 0.0
        if query_tokens:
            q_counts = Counter(query_tokens)
            total_q_tokens = len(query_tokens)
            sum_q_sq = 0.0
            for qt, q_cnt in q_counts.items():
                tf_q = q_cnt / total_q_tokens
                idf_q = term_idf_lookup.get(qt, 1.0)
                w_q = tf_q * idf_q
                query_weights[qt] = w_q
                sum_q_sq += w_q ** 2
            query_norm = math.sqrt(sum_q_sq) if sum_q_sq > 0 else 0.0

        # -------------------------------------------------------------
        # Step F: Score Calculation & Combination (Decision 3)
        # -------------------------------------------------------------
        scored_results: List[Dict[str, Any]] = []

        for did in all_candidate_ids:
            doc = docs_map.get(did)
            if not doc:
                continue

            doc_tags_list = [t["tag_name"] for t in tags_by_doc.get(did, [])]

            # 1. Content Cosine Similarity
            d_norm = doc_norms.get(did, 0.0)
            doc_matched_terms = matched_scores.get(did, {})

            if (
                math.isfinite(query_norm)
                and query_norm > 0
                and math.isfinite(d_norm)
                and d_norm > 0
                and doc_matched_terms
            ):
                dot_product = sum(
                    query_weights.get(term, 0.0) * score
                    for term, score in doc_matched_terms.items()
                )
                raw_cosine = dot_product / (query_norm * d_norm)
                content_score = (
                    min(1.0, max(0.0, raw_cosine))
                    if math.isfinite(raw_cosine)
                    else 0.0
                )
            else:
                content_score = 0.0

            # 2. Metadata Relevance
            raw_meta_score = calculate_metadata_score(
                title=doc["title"],
                description=doc.get("description"),
                tags=doc_tags_list,
                raw_query=clean_query,
                query_tokens=query_tokens,
            )
            meta_score = raw_meta_score if math.isfinite(raw_meta_score) else 0.0

            # 3. Transparent Combination based on document index_status
            idx_status = doc["index_status"]

            if idx_status == "indexed":
                if content_score > 0 and meta_score > 0:
                    # Residual Headroom Boosting formula:
                    # Content cosine similarity is the primary foundation signal.
                    # Metadata match adds a non-regressive bonus proportional to remaining headroom (1 - content).
                    similarity_score = content_score + 0.30 * meta_score * (1.0 - content_score)
                    match_type = "both"
                elif content_score > 0:
                    similarity_score = content_score
                    match_type = "content"
                else:
                    similarity_score = meta_score * 0.60  # Meta only on indexed document
                    match_type = "metadata"
            else:
                # no_text or failed documents rely on metadata search
                content_score = 0.0
                similarity_score = meta_score
                match_type = "metadata"

            # Filter out non-finite or non-positive relevance matches
            if not math.isfinite(similarity_score) or similarity_score <= 0.0:
                continue

            valid_similarity_score = float(similarity_score)
            valid_content_score = float(content_score) if math.isfinite(content_score) and content_score > 0.0 else 0.0
            valid_meta_score = float(meta_score) if math.isfinite(meta_score) and meta_score > 0.0 else 0.0

            # Assemble clean output item
            item_data = {
                "document_id": doc["document_id"],
                "title": doc["title"],
                "description": doc["description"],
                "source_type": doc.get("source_type") or "file",
                "external_url": doc.get("external_url"),
                "file_name": doc.get("file_name"),
                "file_type": doc.get("file_type"),
                "file_size": doc.get("file_size"),
                "year": doc["year"],
                "references_link": doc["references_link"],
                "index_status": doc["index_status"],
                "module": doc["module"],
                "created_at": doc["created_at"].isoformat() if hasattr(doc["created_at"], "isoformat") else str(doc["created_at"]),
                "updated_at": doc["updated_at"].isoformat() if hasattr(doc["updated_at"], "isoformat") else str(doc["updated_at"]),
                "section": {
                    "section_id": doc["section_id"],
                    "section_name": doc["section_name"],
                },
                "category": {
                    "category_id": doc["category_id"],
                    "category_name": doc["category_name"],
                },
                "uploader": {
                    "user_id": doc["user_id"],
                    "full_name": doc["uploader_name"],
                    "division_name": doc["division_name"],
                },
                "tags": tags_by_doc.get(did, []),
                "matched_terms": list(matched_scores.get(did, {}).keys()),
                "similarity_score": valid_similarity_score,
                "content_score": valid_content_score,
                "metadata_score": valid_meta_score,
                "match_type": match_type,
            }
            scored_results.append(item_data)

        # -------------------------------------------------------------
        # Step G: Deterministic Sorting & Pagination
        # -------------------------------------------------------------
        # Sort by: similarity_score DESC, created_at DESC, document_id DESC
        scored_results.sort(
            key=lambda x: (
                x["similarity_score"],
                x["created_at"],
                x["document_id"],
            ),
            reverse=True,
        )

        total_items = len(scored_results)
        page_val = max(1, page)
        limit_val = min(max(1, limit), 50)
        total_pages = math.ceil(total_items / limit_val) if total_items > 0 else 1

        offset = (page_val - 1) * limit_val
        paged_items = scored_results[offset : offset + limit_val]

        return {
            "items": paged_items,
            "pagination": {
                "page": page_val,
                "limit": limit_val,
                "total": total_items,
                "total_items": total_items,
                "total_pages": total_pages,
            },
        }
