import csv
import io
import shutil
import tempfile
import unittest
from pathlib import Path

import docx
import pymupdf

from app.extractor import extract_text_from_file


class TestDocumentExtractor(unittest.TestCase):
    def setUp(self):
        self.test_dir = tempfile.mkdtemp(prefix="madani_test_extractor_")
        self.test_path = Path(self.test_dir)

    def tearDown(self):
        shutil.rmtree(self.test_dir, ignore_errors=True)

    def test_extract_pdf_with_text(self):
        """PDF with valid text layer should return status='extracted'."""
        pdf_file = self.test_path / "sample_text.pdf"
        doc = pymupdf.open()
        page = doc.new_page()
        page.insert_text((50, 50), "Kebijakan Perlindungan Hutan dan Restorasi Gambut di Indonesia.")
        doc.save(str(pdf_file))
        doc.close()

        res = extract_text_from_file(pdf_file)
        self.assertEqual(res.status, "extracted")
        self.assertIn("Perlindungan", res.text)
        self.assertIn("Gambut", res.text)
        self.assertGreater(res.char_count, 0)
        self.assertEqual(res.page_or_row_count, 1)

    def test_extract_pdf_scanned_or_blank_no_text(self):
        """PDF without text layer (blank or scanned image) should return status='no_text'."""
        pdf_file = self.test_path / "blank_scanned.pdf"
        doc = pymupdf.open()
        doc.new_page()  # Blank page without text
        doc.save(str(pdf_file))
        doc.close()

        res = extract_text_from_file(pdf_file)
        self.assertEqual(res.status, "no_text")
        self.assertEqual(res.text, "")
        self.assertEqual(res.page_or_row_count, 1)

    def test_extract_pdf_corrupt(self):
        """Corrupt PDF file should return status='failed' without raising exception."""
        corrupt_file = self.test_path / "corrupt.pdf"
        corrupt_file.write_bytes(b"%PDF-1.4 Mock non-parsable corrupt content")

        res = extract_text_from_file(corrupt_file)
        self.assertEqual(res.status, "failed")
        self.assertEqual(res.text, "")
        self.assertIsNotNone(res.error_message)

    def test_extract_docx_with_text_and_tables(self):
        """Valid DOCX with paragraphs and tables should return status='extracted'."""
        docx_file = self.test_path / "document.docx"
        doc = docx.Document()
        doc.add_paragraph("Laporan Tahunan Program Pengelolaan Lingkungan Hidup.")
        tbl = doc.add_table(rows=1, cols=2)
        tbl.rows[0].cells[0].text = "Indikator"
        tbl.rows[0].cells[1].text = "Realisasi"
        doc.save(str(docx_file))

        res = extract_text_from_file(docx_file)
        self.assertEqual(res.status, "extracted")
        self.assertIn("Laporan Tahunan", res.text)
        self.assertIn("Indikator", res.text)
        self.assertGreater(res.char_count, 0)

    def test_extract_docx_blank_no_text(self):
        """Blank DOCX file should return status='no_text'."""
        docx_file = self.test_path / "blank.docx"
        doc = docx.Document()
        doc.save(str(docx_file))

        res = extract_text_from_file(docx_file)
        self.assertEqual(res.status, "no_text")
        self.assertEqual(res.text, "")

    def test_extract_docx_corrupt(self):
        """Corrupted DOCX file should return status='failed' without raising exception."""
        corrupt_file = self.test_path / "corrupt.docx"
        corrupt_file.write_bytes(b"This is not a valid zip docx archive")

        res = extract_text_from_file(corrupt_file)
        self.assertEqual(res.status, "failed")
        self.assertEqual(res.text, "")
        self.assertIsNotNone(res.error_message)

    def test_extract_csv_utf8_and_latin1(self):
        """CSV with UTF-8 and Latin-1 encoding should extract text cleanly."""
        csv_utf8 = self.test_path / "data_utf8.csv"
        csv_utf8.write_text("Provinsi,Luas Tutupan Hutan,Status\nRiau,500000,Kritis\n", encoding="utf-8")

        res = extract_text_from_file(csv_utf8)
        self.assertEqual(res.status, "extracted")
        self.assertIn("Riau", res.text)
        self.assertIn("Kritis", res.text)

        # Latin-1 with accented characters
        csv_latin1 = self.test_path / "data_latin1.csv"
        csv_latin1.write_text("Region,Kategori\nSumatra,Ekosistem Alami\n", encoding="latin-1")

        res_latin1 = extract_text_from_file(csv_latin1)
        self.assertEqual(res_latin1.status, "extracted")
        self.assertIn("Sumatra", res_latin1.text)

    def test_extract_csv_empty_no_text(self):
        """CSV with only whitespace or empty cells should return status='no_text'."""
        csv_file = self.test_path / "empty.csv"
        csv_file.write_text("   \n,,,\n   \n", encoding="utf-8")

        res = extract_text_from_file(csv_file)
        self.assertEqual(res.status, "no_text")
        self.assertEqual(res.text, "")

    def test_extract_zero_byte_file(self):
        """0-byte file should return status='no_text'."""
        empty_pdf = self.test_path / "zero_byte.pdf"
        empty_pdf.write_bytes(b"")

        res = extract_text_from_file(empty_pdf)
        self.assertEqual(res.status, "no_text")
        self.assertEqual(res.text, "")

    def test_extract_xlsx_and_pptx_returns_no_text(self):
        """Excel (xlsx) and PowerPoint (pptx) must return status='no_text' per specification."""
        xlsx_file = self.test_path / "data.xlsx"
        xlsx_file.write_bytes(b"dummy excel binary content")

        res_xlsx = extract_text_from_file(xlsx_file)
        self.assertEqual(res_xlsx.status, "no_text")
        self.assertEqual(res_xlsx.text, "")

        pptx_file = self.test_path / "presentation.pptx"
        pptx_file.write_bytes(b"dummy pptx binary content")

        res_pptx = extract_text_from_file(pptx_file)
        self.assertEqual(res_pptx.status, "no_text")
        self.assertEqual(res_pptx.text, "")

    def test_extract_unsupported_format(self):
        """Unsupported format (.exe, .zip) should return status='failed'."""
        unsupported = self.test_path / "malicious.exe"
        unsupported.write_bytes(b"binary executable")

        res = extract_text_from_file(unsupported)
        self.assertEqual(res.status, "failed")
        self.assertIn("tidak didukung", res.error_message)

    def test_extract_file_not_found(self):
        """Non-existent file path should return status='failed' without crashing."""
        missing_file = self.test_path / "non_existent.pdf"
        res = extract_text_from_file(missing_file)
        self.assertEqual(res.status, "failed")
        self.assertIn("tidak ditemukan", res.error_message)


if __name__ == "__main__":
    unittest.main()
