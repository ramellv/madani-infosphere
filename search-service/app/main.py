import logging
import tempfile
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, HTTPException, Query, status, UploadFile, File
from pydantic import BaseModel, Field

from app.db import get_db_connection
from app.indexer import get_document_index_stats
from app.pipeline import (
    process_document,
    process_pending_documents,
    reindex_corpus,
    remove_document_index,
)
from app.searcher import search_documents
from app.summarizer import generate_extractive_summary, ALLOWED_SUMMARIZE_EXTENSIONS

logger = logging.getLogger("search_service.main")

app = FastAPI(title="Madani Search Service")


class IndexRequest(BaseModel):
    document_id: int = Field(..., description="ID dokumen yang akan diindeks", gt=0)


class ReindexCorpusRequest(BaseModel):
    module: Optional[str] = Field(None, description="Nama modul target, e.g. 'program' atau None untuk semua")


class SearchRequest(BaseModel):
    query: str = Field(..., description="Kueri pencarian teks")
    module: Optional[str] = Field(None, description="Filter modul: program, knowledge_center, sop")
    section_id: Optional[int] = Field(None, description="Filter section ID")
    category_id: Optional[int] = Field(None, description="Filter category ID")
    year: Optional[int] = Field(None, description="Filter tahun terbit")
    page: int = Field(1, ge=1, description="Nomor halaman")
    limit: int = Field(10, ge=1, le=50, description="Batas dokumen per halaman")


@app.get("/health")
def health():
    return {
        "status": "ok",
        "data": {
            "status": "ok",
        },
    }


@app.get("/health-db")
def health_db():
    connection = get_db_connection()
    try:
        cursor = connection.cursor()
        cursor.execute("SELECT 1")
        result = cursor.fetchone()
        is_ok = bool(result and (result[0] == 1 or (isinstance(result, dict) and list(result.values())[0] == 1)))

        return {
            "status": "ok" if is_ok else "error",
            "database": is_ok,
            "data": {
                "status": "ok" if is_ok else "error",
                "database": is_ok,
            },
        }
    finally:
        cursor.close()
        connection.close()


@app.post("/api/index/pending", status_code=status.HTTP_200_OK)
def trigger_index_all_pending():
    """
    Processes all documents in MariaDB currently marked with index_status='pending'.
    """
    results = process_pending_documents()
    return {
        "data": {
            "total_processed": len(results),
            "results": results,
        },
    }


@app.post("/api/index/reindex-corpus", status_code=status.HTTP_200_OK)
def trigger_reindex_corpus(payload: Optional[ReindexCorpusRequest] = None):
    """
    Executes a controlled, full-corpus reindex to rebalance IDF weights across all documents (Decision 2).
    """
    target_module = payload.module if payload else None
    result = reindex_corpus(target_module)
    return {
        "data": result,
    }


@app.post("/api/index/{document_id}", status_code=status.HTTP_200_OK)
def trigger_index_by_param(document_id: int):
    """
    Trigger the extraction, preprocessing, and indexing pipeline for a specific document.
    """
    result = process_document(document_id)
    if not result.get("success") and result.get("index_status") == "not_found":
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "NOT_FOUND",
                "message": result.get("error", "Dokumen tidak ditemukan."),
            },
        )

    return {
        "data": result,
    }


@app.post("/api/index", status_code=status.HTTP_200_OK)
def trigger_index_by_body(payload: IndexRequest):
    """
    Trigger the extraction, preprocessing, and indexing pipeline using a JSON body.
    """
    return trigger_index_by_param(payload.document_id)


@app.get("/api/index/{document_id}", status_code=status.HTTP_200_OK)
def get_index_details(document_id: int):
    """
    Retrieves the indexed terms count and top terms for the given document ID.
    """
    stats = get_document_index_stats(document_id)
    return {
        "data": stats,
    }


@app.delete("/api/index/{document_id}", status_code=status.HTTP_200_OK)
def delete_document_index_endpoint(document_id: int):
    """
    Deletes all index terms associated with the given document ID.
    """
    result = remove_document_index(document_id)
    return {
        "data": result,
    }


@app.post("/api/search", status_code=status.HTTP_200_OK)
def search_documents_post(payload: SearchRequest):
    """
    Hybrid Search Endpoint (POST):
      Calculates Cosine Similarity on content vectors and combines with metadata matching.
    """
    results = search_documents(
        query=payload.query,
        module=payload.module,
        section_id=payload.section_id,
        category_id=payload.category_id,
        year=payload.year,
        page=payload.page,
        limit=payload.limit,
    )
    return {
        "data": results,
    }


@app.get("/api/search", status_code=status.HTTP_200_OK)
def search_documents_get(
    query: str = Query(..., alias="q", description="Kueri pencarian"),
    module: Optional[str] = Query(None, description="Filter module"),
    section_id: Optional[int] = Query(None, description="Filter section ID"),
    category_id: Optional[int] = Query(None, description="Filter category ID"),
    year: Optional[int] = Query(None, description="Filter year"),
    page: int = Query(1, ge=1, description="Page number"),
    limit: int = Query(10, ge=1, le=50, description="Items per page"),
):
    """
    Hybrid Search Endpoint (GET):
      Convenience GET endpoint supporting query params.
    """
    module_val = module if isinstance(module, str) else None
    section_id_val = section_id if isinstance(section_id, int) else None
    category_id_val = category_id if isinstance(category_id, int) else None
    year_val = year if isinstance(year, int) else None
    page_val = page if isinstance(page, int) else getattr(page, "default", 1)
    limit_val = limit if isinstance(limit, int) else getattr(limit, "default", 10)

    results = search_documents(
        query=query,
        module=module_val,
        section_id=section_id_val,
        category_id=category_id_val,
        year=year_val,
        page=page_val,
        limit=limit_val,
    )
    return {
        "data": results,
    }


MAX_SUMMARIZE_FILE_BYTES = 25 * 1024 * 1024  # 25 MB max limit


@app.post("/api/summarize", status_code=status.HTTP_200_OK)
async def summarize_document(file: UploadFile = File(...)):
    """
    On-demand extractive summarization endpoint for uploaded files (Module 10).
    Processes PDF, DOCX, and CSV files safely using a temporary file.
    Does NOT store files permanently and guarantees resource cleanup.
    """
    original_name = file.filename or ""
    ext = Path(original_name).suffix.lower()

    if not ext or ext not in ALLOWED_SUMMARIZE_EXTENSIONS:
        return {
            "data": {
                "status": "unsupported_format",
                "summary": "",
                "char_count": 0,
                "message": f"Format berkas '{ext}' tidak didukung untuk pembuatan ringkasan. Format yang didukung: PDF, DOCX, CSV.",
            }
        }

    temp_path = None
    try:
        # Create a temporary file with the matching extension
        with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
            temp_path = Path(tmp.name)
            total_bytes = 0
            while True:
                chunk = await file.read(65536)  # 64 KB chunks
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > MAX_SUMMARIZE_FILE_BYTES:
                    return {
                        "data": {
                            "status": "failed",
                            "summary": "",
                            "char_count": 0,
                            "message": "Ukuran berkas melebihi batas maksimum 25 MB.",
                        }
                    }
                tmp.write(chunk)

        if total_bytes == 0:
            return {
                "data": {
                    "status": "no_text",
                    "summary": "",
                    "char_count": 0,
                    "message": "Berkas berukuran 0 byte (kosong).",
                }
            }

        # Run deterministic extractive summarization
        result = generate_extractive_summary(temp_path, original_filename=original_name)

        return {
            "data": {
                "status": result.status,
                "summary": result.summary,
                "char_count": result.char_count,
                "message": result.message,
            }
        }
    except Exception as exc:
        logger.error("[SUMMARIZE_ENDPOINT_ERROR] Gagal memproses berkas %s: %s", original_name, exc)
        return {
            "data": {
                "status": "failed",
                "summary": "",
                "char_count": 0,
                "message": "Terjadi kesalahan saat memproses ringkasan berkas.",
            }
        }
    finally:
        # Clean up temporary file strictly on both success and failure
        if temp_path and temp_path.exists():
            try:
                temp_path.unlink(missing_ok=True)
            except OSError:
                pass
        await file.close()
