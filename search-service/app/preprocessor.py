import re
from typing import List, Set
from Sastrawi.Stemmer.StemmerFactory import StemmerFactory
from Sastrawi.StopWordRemover.StopWordRemoverFactory import StopWordRemoverFactory

# Indonesian root words that are vital domain concepts in environmental/ECM governance
# Sastrawi's default stopword set includes these roots (e.g. 'lanjut' in 'berkelanjutan', 'baik' in 'memperbaiki').
# Removing them from the stopword set prevents critical search keywords from being lost after stemming.
_PRESERVED_ROOT_WORDS: Set[str] = {
    "lanjut",   # berkelanjutan, keberlanjutan, kelanjutan, melanjutkan
    "baik",     # memperbaiki, perbaikan, terbaik, kebaikan
    "guna",     # penggunaan, kegunaan, daya guna, tata guna
    "kerja",    # rencana kerja, kinerja, kerjasama
    "sumber",   # sumber daya, sumberdaya
    "tempat",   # setempat, penempatan
    "tambah",   # pertambahan, bertambah, nilai tambah
    "penting",  # kepentingan
}

# Initialize Sastrawi components once at module load
_stopword_factory = StopWordRemoverFactory()
_indonesian_stopwords: Set[str] = set(_stopword_factory.get_stop_words()) - _PRESERVED_ROOT_WORDS

# Controlled common English stopwords (Decision 4)
_english_stopwords: Set[str] = {
    "a", "an", "the", "and", "or", "but", "in", "on", "at", "to", "for", "of",
    "with", "by", "from", "up", "about", "into", "over", "after", "is", "are",
    "was", "were", "be", "been", "being", "have", "has", "had", "do", "does",
    "did", "can", "could", "should", "would", "will", "shall", "may", "might",
    "must", "it", "its", "this", "that", "these", "those", "we", "they", "them",
    "their", "our", "you", "your", "as", "so", "if", "than", "not", "no", "all",
}

# Combined stopword set
_all_stopwords: Set[str] = _indonesian_stopwords.union(_english_stopwords)

# Curated set of common English vocabulary words in environmental / ECM domain
# These words are NOT subjected to Indonesian PySastrawi morphological stemming (Decision 4)
_english_vocabulary: Set[str] = {
    "report", "monitoring", "forest", "forestry", "climate", "change", "carbon",
    "peatland", "peatlands", "governance", "biodiversity", "conservation",
    "sustainable", "management", "policy", "project", "program", "energy",
    "data", "analysis", "guideline", "guidelines", "brief", "workplan",
    "action", "meeting", "review", "assessment", "environment", "environmental",
    "community", "indigenous", "land", "use", "rights", "ecosystem", "ecosystems",
    "emission", "emissions", "water", "resource", "resources", "strategy",
    "baseline", "target", "indicator", "indicators", "annual", "quarterly",
    "evaluation", "framework", "stakeholder", "stakeholders", "development",
    "impact", "global", "local", "national", "regional", "overview", "study",
    "case", "method", "methods", "result", "results", "discussion", "conclusion",
}

_stemmer_factory = StemmerFactory()
_stemmer = _stemmer_factory.create_stemmer()

# Word-level stem cache to accelerate processing of repeated words across documents
_stem_cache: dict[str, str] = {}


def get_stopwords() -> Set[str]:
    """Returns the combined set of configured Indonesian and English stopwords."""
    return _all_stopwords


def get_english_stopwords() -> Set[str]:
    """Returns the controlled set of English stopwords."""
    return _english_stopwords


def is_english_word(word: str) -> bool:
    """Checks whether a token belongs to common English vocabulary."""
    return word.lower() in _english_vocabulary


def clean_and_tokenize(text: str) -> List[str]:
    """
    Cleans raw text by case-folding and extracting alphabetic sequences.
    Filters out single-character tokens.
    """
    if not text:
        return []
    words = re.findall(r"[a-zA-Z]+", text.lower())
    return [w for w in words if len(w) >= 2]


def remove_stopwords(words: List[str]) -> List[str]:
    """Filters out Indonesian and English stopwords from a list of words."""
    return [w for w in words if w not in _all_stopwords]


def stem_tokens(words: List[str]) -> List[str]:
    """
    Stems words to their root Indonesian form using PySastrawi.
    Words recognized as English are preserved in literal form without Sastrawi stemming (Decision 4).
    Uses word-level caching to prevent repeated stem calculations.
    """
    result: List[str] = []
    for w in words:
        # If the word is recognized as English, preserve literal form
        if is_english_word(w):
            result.append(w)
            continue

        if w not in _stem_cache:
            _stem_cache[w] = _stemmer.stem(w)
        stemmed = _stem_cache[w]
        if stemmed and len(stemmed) >= 2 and stemmed not in _all_stopwords:
            result.append(stemmed)
    return result


def preprocess_text(text: str) -> List[str]:
    """
    Full text preprocessing pipeline:
      1. Case folding & extraction of alphabetic tokens.
      2. Initial stopword removal (Indonesian & English).
      3. Morphological processing (PySastrawi for Indonesian, literal for English).
      4. Secondary stopword and length filtering on stemmed terms.
    Returns:
      List of preprocessed token strings.
    """
    if not text or not text.strip():
        return []

    tokens = clean_and_tokenize(text)
    filtered = remove_stopwords(tokens)
    stemmed = stem_tokens(filtered)
    return stemmed
