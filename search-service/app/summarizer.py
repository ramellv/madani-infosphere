import logging
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

import pymupdf

from app.config import EXTRACTABLE_EXTENSIONS, NO_TEXT_EXTENSIONS
from app.extractor import ExtractionResult, extract_csv, extract_docx
from app.preprocessor import clean_and_tokenize, get_stopwords

logger = logging.getLogger("search_service.summarizer")

ALLOWED_SUMMARIZE_EXTENSIONS: Set[str] = {".pdf", ".docx", ".csv"}
MAX_SUMMARY_PAGES: int = 8
MAX_EXTRACT_CHARS: int = 30000
MIN_SENTENCE_CHARS: int = 40
MAX_SENTENCE_CHARS: int = 400
MIN_SENTENCE_WORDS: int = 6

# Adaptive length targets
TARGET_SHORT_DOC_CHARS: int = 350
TARGET_LONG_DOC_CHARS: int = 650
TARGET_MAX_SUMMARY_CHARS: int = 780
MAX_SENTENCES_SHORT: int = 3
MAX_SENTENCES_LONG: int = 5


@dataclass
class SummaryResult:
    """
    Structured outcome of extractive summarization.
    Status can be:
      - 'success': Summary generated successfully.
      - 'no_text': Source file contains no extractable text or text is too brief to summarize.
      - 'unsupported_format': File extension is not supported for summarization.
      - 'failed': Extraction failed due to corrupted file or internal error.
    """
    status: str
    summary: str
    char_count: int
    message: str


def clean_line_noise(text: str) -> str:
    """
    Removes boilerplate lines prior to paragraph reassembly:
    - Standalone page numbers (e.g. '1', 'Halaman 2 dari 10', 'Page 3 of 15')
    - Table of contents entries with dot leaders (e.g. 'Bab 1 Pendahuluan ......... 3')
    - Running headers/footers appearing repeatedly across text blocks
    """
    if not text:
        return ""

    lines = text.split("\n")
    cleaned_lines: List[str] = []

    # Count normalized line occurrences to identify repeated running headers/footers
    line_counts: Dict[str, int] = {}
    for l in lines:
        norm = re.sub(r"\s+", " ", l.strip().lower())
        if len(norm) > 10:
            line_counts[norm] = line_counts.get(norm, 0) + 1

    for l in lines:
        s = l.strip()
        if not s:
            cleaned_lines.append("")
            continue

        # 1. Standalone page numbers or pagination formats
        if re.match(r"^(halaman\s+\d+(\s+dari\s+\d+)?|page\s+\d+(\s+of\s+\d+)?|\d+\s*/\s*\d+|\d+)$", s, re.IGNORECASE):
            continue

        # 2. Table of contents / index dot leaders
        if re.search(r"\.{3,}\s*\d*$", s):
            continue

        # 3. Repeated running headers / footers (lines appearing >= 2 times across pages)
        norm = re.sub(r"\s+", " ", s.lower())
        if len(norm) > 12 and line_counts.get(norm, 0) >= 2:
            # If line is short or doesn't end with sentence terminator, it's boilerplate
            if not s.endswith((".", "!", "?")) or len(s) < 80:
                continue

        # 4. Standalone diagram / flowchart connector lines
        if re.search(r"[→⇒«»]|->|<-", s):
            continue

        # 5. Form metadata / signature rows (e.g. 'Disetujui oleh: ...')
        if re.search(r"^(disetujui\s+oleh|diperiksa\s+oleh|revisi\s+ke|nama\s+dokumen)\b", s, re.IGNORECASE):
            continue

        cleaned_lines.append(l)

    return "\n".join(cleaned_lines)


def dewrap_text(raw_text: str) -> str:
    """
    De-wraps visual line breaks into coherent prose paragraphs and de-hyphenates words.
    Preserves meaningful paragraph boundaries while fixing line breaks split mid-sentence.
    """
    if not raw_text or not raw_text.strip():
        return ""

    # Pre-clean line-level boilerplate (page numbers, running headers)
    pre_cleaned = clean_line_noise(raw_text)

    # Normalize unicode zero-width spaces and control characters
    t = pre_cleaned.replace("\u200b", "").replace("\xa0", " ").replace("\x0c", " ")
    t = re.sub(r"[ \t]+", " ", t)

    # De-hyphenate words broken across line breaks (e.g. 'pember-\n dayaan' -> 'pemberdayaan')
    def dehyphen(match: re.Match) -> str:
        w1, w2 = match.group(1), match.group(2)
        if w1.lower() == w2.lower():
            return f"{w1}-{w2}"
        return f"{w1}{w2}"

    t = re.sub(r"(\b[a-zA-Z]{2,})-\s*\n\s*([a-zA-Z]{2,}\b)", dehyphen, t)

    # Reassemble paragraphs: lines that are soft-wrapped are merged with a space
    lines = [l.strip() for l in t.split("\n")]
    paragraphs: List[str] = []
    current_p: List[str] = []

    for line in lines:
        if not line:
            if current_p:
                paragraphs.append(" ".join(current_p))
                current_p = []
            continue

        # Major section numbers or chapter headers start a new paragraph
        if re.match(r"^(BAB\s+[IVXLCDM]+|\d+(\.\d+)*\s+[A-Z])", line):
            if current_p:
                paragraphs.append(" ".join(current_p))
                current_p = []
            paragraphs.append(line)
            continue

        current_p.append(line)

    if current_p:
        paragraphs.append(" ".join(current_p))

    merged = "\n\n".join(paragraphs)

    # Fix punctuation anomalies introduced by scan artifacts (e.g. ',.' or '..')
    merged = re.sub(r",\s*\.", ".", merged)
    merged = re.sub(r"\.{2,}", ".", merged)

    return merged


def split_into_sentences(text: str) -> List[str]:
    """
    Splits document text into clean, grammatically sound candidate sentences.
    Filters out noise, diagram arrows, form labels, and severed clause fragments.
    """
    cleaned = dewrap_text(text)
    if not cleaned.strip():
        return []

    raw_paras = [p.strip() for p in cleaned.split("\n\n") if p.strip()]
    sentence_splitter = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\(\"\'\u201c\u2018])")

    candidates: List[str] = []
    seen: Set[str] = set()
    fragment_starts: Set[str] = {"bahwa", "dan", "atau", "serta", "yaitu", "yakni", "sehingga"}

    for p in raw_paras:
        subs = sentence_splitter.split(p)
        for s in subs:
            s_clean = s.strip()
            if not s_clean:
                continue

            # Skip diagram arrows or flowchart relations inside candidate sentence
            if re.search(r"[→⇒«»]|->|<-", s_clean):
                continue

            # Skip form signatures / revision histories inside candidate sentence
            if re.search(r"\b(disetujui\s+oleh|diperiksa\s+oleh|revisi\s+ke|nama\s+dokumen)\b", s_clean, re.IGNORECASE):
                continue

            # 1. Length & word count check
            if len(s_clean) < MIN_SENTENCE_CHARS or len(s_clean) > MAX_SENTENCE_CHARS:
                continue

            words = s_clean.split()
            if len(words) < MIN_SENTENCE_WORDS:
                continue

            # 2. Alphabetic ratio (reject table dumps or code snippets)
            alpha_ratio = sum(1 for c in s_clean if c.isalpha()) / len(s_clean)
            if alpha_ratio < 0.65:
                continue

            # 3. Capitalization: must start with capital letter, digit, or quote
            if not re.match(r'^[A-Z0-9\"\'\u201c\u2018]', s_clean):
                continue

            # 4. Avoid severed fragments starting with subordinating conjunctions
            first_w = words[0].lower().rstrip(",.:;")
            if first_w in fragment_starts:
                continue

            # 5. Must not end with incomplete punctuation (comma, colon, semicolon, hyphen)
            if s_clean.endswith((",", ":", ";", "-")):
                continue

            # 6. Deduplication
            norm = re.sub(r"\s+", " ", s_clean.lower())
            if norm in seen:
                continue

            seen.add(norm)
            candidates.append(s_clean)

    return candidates


def score_and_select_sentences(sentences: List[str], title_hint: str = "") -> str:
    """
    Selects representative sentences using multi-signal scoring and MMR diversity.
    Produces adaptive 400-700 character summaries for rich documents, and proportional
    1-3 sentence summaries for shorter texts, preserving chronological narrative order.
    """
    if not sentences:
        return ""

    if len(sentences) == 1:
        s = sentences[0]
        if not s.endswith((".", "!", "?")):
            s += "."
        return s

    stopwords = get_stopwords()
    word_freq: Dict[str, int] = {}
    sentence_tokens: List[List[str]] = []

    for s in sentences:
        tokens = [t for t in clean_and_tokenize(s) if t not in stopwords and len(t) >= 3]
        sentence_tokens.append(tokens)
        for t in tokens:
            word_freq[t] = word_freq.get(t, 0) + 1

    max_freq = max(word_freq.values()) if word_freq else 1

    # Extract title tokens for topic overlap
    title_tokens: Set[str] = set()
    if title_hint:
        title_tokens = {t for t in clean_and_tokenize(title_hint) if t not in stopwords and len(t) >= 3}

    scored_candidates = []
    total_sentences = len(sentences)

    for idx, (tokens, s) in enumerate(zip(sentence_tokens, sentences)):
        if not tokens:
            continue

        # 1. Normalized Term Centrality
        tf_sum = sum(word_freq[t] / max_freq for t in tokens)
        centrality = tf_sum / (len(tokens) ** 0.5)

        # 2. Title & Heading Overlap
        title_factor = 1.0
        if title_tokens:
            overlap = len(set(tokens) & title_tokens) / len(title_tokens)
            title_factor += min(0.4, overlap * 0.8)

        # 3. Position Bias (Opening purpose & closing conclusions)
        pos_factor = 1.0
        if idx == 0:
            pos_factor = 1.35
        elif idx < 3:
            pos_factor = 1.2
        elif idx >= int(total_sentences * 0.85):
            pos_factor = 1.15

        # 4. Sentence Length Quality (optimal around 14-32 words)
        words_count = len(s.split())
        len_factor = 1.0
        if 14 <= words_count <= 32:
            len_factor = 1.05
        elif words_count < 10:
            len_factor = 0.85
        elif words_count > 38:
            len_factor = 0.9

        # 5. Numerical / Concrete Data Signal (years, percentages, metrics)
        num_factor = 1.0
        if re.search(r"\b(20\d\d|\d+[\.,]\d+%|\d+%\b)", s):
            num_factor = 1.1

        final_score = centrality * title_factor * pos_factor * len_factor * num_factor
        scored_candidates.append({
            "index": idx,
            "text": s,
            "score": final_score,
            "tokens": set(tokens),
        })

    if not scored_candidates:
        return sentences[0]

    # Rank by score descending
    scored_candidates.sort(key=lambda x: x["score"], reverse=True)

    # Adaptive Target:
    # Short doc (<= 5 sentences): target 2-3 sentences (~300-450 chars)
    # Long doc (> 5 sentences): target 3-5 sentences (~450-700 chars)
    max_sentences = MAX_SENTENCES_LONG if total_sentences >= 6 else min(MAX_SENTENCES_SHORT, total_sentences)
    target_chars = TARGET_LONG_DOC_CHARS if total_sentences >= 6 else TARGET_SHORT_DOC_CHARS

    selected: List[dict] = []
    accumulated_chars = 0

    for cand in scored_candidates:
        if len(selected) >= max_sentences:
            break

        proposed_len = accumulated_chars + len(cand["text"]) + (1 if selected else 0)
        if selected and proposed_len > TARGET_MAX_SUMMARY_CHARS:
            continue

        # MMR Jaccard Redundancy Check against already selected sentences
        redundant = False
        for sel in selected:
            inter = len(cand["tokens"] & sel["tokens"])
            union = len(cand["tokens"] | sel["tokens"])
            jaccard = inter / union if union > 0 else 0
            if jaccard > 0.42:
                redundant = True
                break

        if redundant:
            continue

        selected.append(cand)
        accumulated_chars = proposed_len

        # If we have reached target sentences and target chars, stop
        if len(selected) >= 3 and accumulated_chars >= target_chars:
            break

    if not selected:
        selected.append(scored_candidates[0])

    # Reorder chronologically according to document narrative flow
    selected.sort(key=lambda x: x["index"])
    result_text = " ".join(item["text"] for item in selected).strip()

    if result_text and not result_text.endswith((".", "!", "?")):
        result_text += "."

    return result_text


def extract_text_for_summary(file_path: Path, max_pages: int = MAX_SUMMARY_PAGES) -> ExtractionResult:
    """
    Extracts leading text layer specifically for summarization.
    For PDF, limits extraction to the first `max_pages` pages to maintain sub-second response times.
    Reuses existing extractors for DOCX and CSV with extended character limit.
    """
    path = Path(file_path)
    if not path.exists() or not path.is_file():
        return ExtractionResult(
            status="failed",
            text="",
            error_message="Berkas fisik tidak ditemukan di sistem.",
        )

    ext = path.suffix.lower()
    if ext in NO_TEXT_EXTENSIONS:
        return ExtractionResult(
            status="no_text",
            text="",
            error_message="Format spreadsheet atau presentasi tidak mendukung ekstraksi teks ringkasan otomatis.",
        )

    if ext not in ALLOWED_SUMMARIZE_EXTENSIONS:
        return ExtractionResult(
            status="failed",
            text="",
            error_message=f"Format berkas '{ext}' tidak didukung untuk pembuatan ringkasan.",
        )

    if path.stat().st_size == 0:
        return ExtractionResult(
            status="no_text",
            text="",
            error_message="Berkas berukuran 0 byte (kosong).",
        )

    # 1. PDF with page limit
    if ext == ".pdf":
        doc = None
        try:
            doc = pymupdf.open(str(path))
            page_count = len(doc)
            if page_count == 0:
                return ExtractionResult(status="no_text", text="")

            chunks: List[str] = []
            pages_to_read = min(page_count, max_pages)
            for idx in range(pages_to_read):
                page_text = doc[idx].get_text()
                if page_text and page_text.strip():
                    chunks.append(page_text.strip())

            full_text = "\n\n".join(chunks).strip()
            if not full_text:
                return ExtractionResult(
                    status="no_text",
                    text="",
                    page_or_row_count=page_count,
                )

            if len(full_text) > MAX_EXTRACT_CHARS:
                full_text = full_text[:MAX_EXTRACT_CHARS]

            return ExtractionResult(
                status="extracted",
                text=full_text,
                char_count=len(full_text),
                page_or_row_count=pages_to_read,
            )
        except Exception as exc:
            logger.warning("[SUMMARIZER][PDF_FAILED] Gagal membaca PDF %s: %s", path.name, exc)
            return ExtractionResult(
                status="failed",
                text="",
                error_message="Berkas PDF rusak atau tidak dapat dibaca.",
            )
        finally:
            if doc is not None:
                doc.close()

    # 2. DOCX reuse
    if ext == ".docx":
        res = extract_docx(path)
        if res.status == "extracted" and len(res.text) > MAX_EXTRACT_CHARS:
            res.text = res.text[:MAX_EXTRACT_CHARS]
            res.char_count = len(res.text)
        return res

    # 3. CSV reuse
    if ext == ".csv":
        res = extract_csv(path)
        if res.status == "extracted" and len(res.text) > MAX_EXTRACT_CHARS:
            res.text = res.text[:MAX_EXTRACT_CHARS]
            res.char_count = len(res.text)
        return res

    return ExtractionResult(status="failed", text="", error_message="Format tidak didukung.")


def generate_extractive_summary(file_path: Path, original_filename: Optional[str] = None) -> SummaryResult:
    """
    Main entry point for generating deterministic extractive summaries from a document file.
    Safely handles:
      - Extraction failure or corrupted file
      - Files with no extractable text layer (PDF scan, 0-byte, XLSX, PPTX)
      - Non-supported formats
      - Text that is too brief to form a meaningful summary
    """
    path = Path(file_path)
    ext = Path(original_filename).suffix.lower() if original_filename else path.suffix.lower()

    if ext in NO_TEXT_EXTENSIONS:
        return SummaryResult(
            status="no_text",
            summary="",
            char_count=0,
            message="Format spreadsheet atau presentasi tidak mendukung ekstraksi ringkasan teks otomatis.",
        )

    if ext not in ALLOWED_SUMMARIZE_EXTENSIONS:
        return SummaryResult(
            status="unsupported_format",
            summary="",
            char_count=0,
            message=f"Format berkas '{ext}' tidak didukung untuk pembuatan ringkasan. Format yang didukung: PDF, DOCX, CSV.",
        )

    extraction = extract_text_for_summary(path)

    if extraction.status == "no_text":
        return SummaryResult(
            status="no_text",
            summary="",
            char_count=0,
            message="Dokumen tidak memiliki lapisan teks yang cukup untuk diringkas secara otomatis (misalnya dokumen hasil pemindaian/scan).",
        )

    if extraction.status == "failed":
        return SummaryResult(
            status="failed",
            summary="",
            char_count=0,
            message=extraction.error_message or "Gagal membaca atau memproses berkas dokumen.",
        )

    raw_text = extraction.text.strip()
    if len(raw_text) < 40:
        return SummaryResult(
            status="no_text",
            summary="",
            char_count=0,
            message="Teks dokumen terlalu pendek untuk menghasilkan ringkasan yang bermakna.",
        )

    sentences = split_into_sentences(raw_text)
    if not sentences:
        # Fallback for un-splittable single block text: find first natural sentence ending
        fallback_match = re.search(r"^.{50,300}?[.!?](?:\s|$)", raw_text, re.DOTALL)
        fallback_slice = fallback_match.group(0).strip() if fallback_match else raw_text[:250].strip()
        if fallback_slice and not fallback_slice.endswith((".", "!", "?")):
            fallback_slice += "."
        return SummaryResult(
            status="success",
            summary=fallback_slice,
            char_count=len(fallback_slice),
            message="Ringkasan awal berhasil diambil.",
        )

    # Derive title hint from original_filename or first non-empty line
    title_hint = ""
    if original_filename:
        title_hint = Path(original_filename).stem.replace("_", " ").replace("-", " ")

    summary = score_and_select_sentences(sentences, title_hint=title_hint)

    return SummaryResult(
        status="success",
        summary=summary,
        char_count=len(summary),
        message="Ringkasan deskripsi berhasil dibuat.",
    )
