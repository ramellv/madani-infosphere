import csv
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import pymupdf
import docx
from app.config import EXTRACTABLE_EXTENSIONS, NO_TEXT_EXTENSIONS

logger = logging.getLogger("search_service.extractor")


@dataclass
class ExtractionResult:
    """
    Data structure representing the outcome of a document text extraction attempt.
    Status can be:
      - 'extracted': Text was successfully extracted and is non-empty.
      - 'no_text': The file is valid but contains no extractable text layer (scanned/empty/XLSX/PPTX).
      - 'failed': Extraction failed due to corrupted file, missing file, or unsupported format.
    """
    status: str
    text: str
    error_message: Optional[str] = None
    char_count: int = 0
    page_or_row_count: int = 0


def extract_pdf(path: Path) -> ExtractionResult:
    """Extracts text from a PDF file using PyMuPDF."""
    doc = None
    try:
        doc = pymupdf.open(str(path))
        page_count = len(doc)
        text_chunks = []
        for page in doc:
            page_text = page.get_text()
            if page_text:
                text_chunks.append(page_text)

        full_text = "\n".join(text_chunks).strip()
        if not full_text:
            return ExtractionResult(
                status="no_text",
                text="",
                page_or_row_count=page_count,
            )

        return ExtractionResult(
            status="extracted",
            text=full_text,
            char_count=len(full_text),
            page_or_row_count=page_count,
        )
    except Exception as exc:
        logger.warning(
            "[EXTRACTOR][PDF_FAILED] Gagal mengekstrak PDF %s: %s",
            path.name,
            type(exc).__name__,
        )
        return ExtractionResult(
            status="failed",
            text="",
            error_message="Berkas PDF rusak atau tidak dapat dibaca.",
        )
    finally:
        if doc is not None:
            doc.close()


def extract_docx(path: Path) -> ExtractionResult:
    """Extracts text and tables from a DOCX file using python-docx."""
    try:
        doc = docx.Document(str(path))
        paragraphs = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]

        table_lines = []
        for table in doc.tables:
            for row in table.rows:
                cells = [cell.text.strip() for cell in row.cells if cell.text and cell.text.strip()]
                if cells:
                    table_lines.append(" ".join(cells))

        all_lines = paragraphs + table_lines
        full_text = "\n".join(all_lines).strip()

        if not full_text:
            return ExtractionResult(
                status="no_text",
                text="",
                page_or_row_count=len(paragraphs),
            )

        return ExtractionResult(
            status="extracted",
            text=full_text,
            char_count=len(full_text),
            page_or_row_count=len(paragraphs),
        )
    except Exception as exc:
        logger.warning(
            "[EXTRACTOR][DOCX_FAILED] Gagal mengekstrak DOCX %s: %s",
            path.name,
            type(exc).__name__,
        )
        return ExtractionResult(
            status="failed",
            text="",
            error_message="Berkas Word (DOCX) rusak atau tidak valid.",
        )


def extract_csv(path: Path) -> ExtractionResult:
    """Extracts text from a CSV file trying common text encodings."""
    encodings_to_try = ["utf-8-sig", "utf-8", "latin-1", "cp1252"]
    last_error = None

    for enc in encodings_to_try:
        try:
            with open(path, mode="r", encoding=enc, errors="strict") as f:
                reader = csv.reader(f)
                rows_text = []
                for row in reader:
                    cells = [cell.strip() for cell in row if cell and cell.strip()]
                    if cells:
                        rows_text.append(" ".join(cells))

                full_text = "\n".join(rows_text).strip()
                if not full_text:
                    return ExtractionResult(
                        status="no_text",
                        text="",
                        page_or_row_count=len(rows_text),
                    )

                return ExtractionResult(
                    status="extracted",
                    text=full_text,
                    char_count=len(full_text),
                    page_or_row_count=len(rows_text),
                )
        except (UnicodeDecodeError, csv.Error) as err:
            last_error = err
            continue
        except Exception as exc:
            logger.warning(
                "[EXTRACTOR][CSV_FAILED] Gagal mengekstrak CSV %s: %s",
                path.name,
                type(exc).__name__,
            )
            return ExtractionResult(
                status="failed",
                text="",
                error_message="Berkas CSV rusak atau tidak dapat dibaca.",
            )

    logger.warning(
        "[EXTRACTOR][CSV_ENCODING_FAILED] Gagal membaca CSV %s dengan encoding yang didukung: %s",
        path.name,
        type(last_error).__name__ if last_error else "Unknown",
    )
    return ExtractionResult(
        status="failed",
        text="",
        error_message="Gagal membaca berkas CSV karena format encoding tidak didukung.",
    )


def extract_text_from_file(file_path: Path | str, file_type: Optional[str] = None) -> ExtractionResult:
    """
    Main dispatch function for document text extraction.
    Handles:
      - File existence and non-empty checks.
      - Supported formats: PDF, DOCX, CSV.
      - Explicit no_text formats: XLSX, PPTX.
      - Corrupted or unreadable files (returns 'failed' without raising).
      - Empty or scanned files without text (returns 'no_text').
    """
    path = Path(file_path)

    # 1. Check file existence
    if not path.exists():
        logger.warning("[EXTRACTOR][NOT_FOUND] Berkas fisik tidak ditemukan: %s", path.name)
        return ExtractionResult(
            status="failed",
            text="",
            error_message="Berkas fisik tidak ditemukan di sistem penyimpanan server.",
        )

    if not path.is_file():
        logger.warning("[EXTRACTOR][INVALID_PATH] Path bukan merupakan berkas reguler: %s", path.name)
        return ExtractionResult(
            status="failed",
            text="",
            error_message="Jalur berkas tidak merujuk ke berkas yang valid.",
        )

    # 2. Check 0-byte file
    try:
        file_size = path.stat().st_size
    except OSError as err:
        logger.warning("[EXTRACTOR][STAT_FAILED] Gagal membaca ukuran berkas %s: %s", path.name, err)
        return ExtractionResult(
            status="failed",
            text="",
            error_message="Gagal mengakses atribut berkas fisik.",
        )

    if file_size == 0:
        return ExtractionResult(
            status="no_text",
            text="",
            error_message="Berkas berukuran 0 byte (kosong).",
        )

    # 3. Format detection and dispatch
    ext = path.suffix.lower()

    # Formats designated as no_text by specification (XLSX, PPTX)
    if ext in NO_TEXT_EXTENSIONS:
        return ExtractionResult(
            status="no_text",
            text="",
        )

    # Supported extractable formats
    if ext == ".pdf":
        return extract_pdf(path)
    if ext == ".docx":
        return extract_docx(path)
    if ext == ".csv":
        return extract_csv(path)

    # Unsupported format
    logger.warning("[EXTRACTOR][UNSUPPORTED_FORMAT] Format ekstensi %s tidak didukung", ext)
    return ExtractionResult(
        status="failed",
        text="",
        error_message=f"Format berkas '{ext}' tidak didukung untuk ekstraksi teks pencarian.",
    )
