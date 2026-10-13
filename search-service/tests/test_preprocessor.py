import unittest
from app.preprocessor import (
    clean_and_tokenize,
    remove_stopwords,
    stem_tokens,
    preprocess_text,
    get_stopwords,
)


class TestPreprocessor(unittest.TestCase):
    def test_clean_and_tokenize(self):
        """Should lowercase and split text on punctuation, removing single letters."""
        raw = "Kebijakan Hutan 2026, Melindungi Aset-Aset Negara & Ekosistem!"
        tokens = clean_and_tokenize(raw)
        self.assertIn("kebijakan", tokens)
        self.assertIn("hutan", tokens)
        self.assertIn("melindungi", tokens)
        self.assertNotIn("2026", tokens)
        self.assertNotIn("&", tokens)

    def test_remove_stopwords(self):
        """Should filter out common Indonesian stopwords."""
        stopwords = get_stopwords()
        self.assertTrue("dan" in stopwords)
        self.assertTrue("yang" in stopwords)
        self.assertTrue("untuk" in stopwords)

        words = ["rencana", "aksi", "untuk", "pengelolaan", "hutan", "dan", "gambut"]
        filtered = remove_stopwords(words)
        self.assertIn("rencana", filtered)
        self.assertIn("aksi", filtered)
        self.assertIn("pengelolaan", filtered)
        self.assertNotIn("untuk", filtered)
        self.assertNotIn("dan", filtered)

    def test_stem_tokens(self):
        """Should stem Indonesian words to root forms using PySastrawi."""
        words = ["perencanaan", "pembangunan", "penelitian", "pengawasan"]
        stemmed = stem_tokens(words)
        self.assertEqual(stemmed, ["rencana", "bangun", "teliti", "awas"])

    def test_preprocess_text_full_pipeline(self):
        """End-to-end preprocessing pipeline for Indonesian text."""
        text = "Pemerintah sedang merencanakan pembangunan hutan lindung di seluruh wilayah penelitian."
        tokens = preprocess_text(text)
        self.assertIn("perintah", tokens)
        self.assertIn("rencana", tokens)
        self.assertIn("bangun", tokens)
        self.assertIn("hutan", tokens)
        self.assertIn("lindung", tokens)
        self.assertIn("wilayah", tokens)
        self.assertIn("teliti", tokens)
        self.assertNotIn("yang", tokens)
        self.assertNotIn("di", tokens)

    def test_preprocess_text_empty_and_special_chars(self):
        """Empty text and punctuation only should return empty list."""
        self.assertEqual(preprocess_text(""), [])
        self.assertEqual(preprocess_text("   "), [])
        self.assertEqual(preprocess_text("12345 !@#$%^&*()"), [])

    def test_preserved_root_words_regression(self):
        """
        Regression test: words like 'berkelanjutan' (root: lanjut) and 'memperbaiki' (root: baik)
        must not be discarded as stopwords after stemming.
        """
        self.assertEqual(preprocess_text("berkelanjutan"), ["lanjut"])
        self.assertEqual(preprocess_text("keberlanjutan"), ["lanjut"])
        self.assertEqual(preprocess_text("memperbaiki"), ["baik"])
        self.assertEqual(preprocess_text("perbaikan"), ["baik"])

        # Domain phrases
        guna_tokens = preprocess_text("tata guna lahan")
        self.assertIn("guna", guna_tokens)
        self.assertIn("lahan", guna_tokens)

        kerja_tokens = preprocess_text("rencana kerja")
        self.assertIn("kerja", kerja_tokens)

        sumber_tokens = preprocess_text("sumber daya alam")
        self.assertIn("sumber", sumber_tokens)

        madani_tokens = preprocess_text("Yayasan Madani Berkelanjutan")
        self.assertIn("lanjut", madani_tokens)
        self.assertIn("madani", madani_tokens)

        # Pure stopwords must still be stripped
        self.assertEqual(preprocess_text("dan yang di ke dari"), [])


if __name__ == "__main__":
    unittest.main()
