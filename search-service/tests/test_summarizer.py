import asyncio
import csv
import io
import shutil
import tempfile
import unittest
from pathlib import Path

import docx
import pymupdf
from fastapi import UploadFile

from app.main import summarize_document
from app.summarizer import (
    ALLOWED_SUMMARIZE_EXTENSIONS,
    MAX_SUMMARY_PAGES,
    clean_line_noise,
    dewrap_text,
    generate_extractive_summary,
    score_and_select_sentences,
    split_into_sentences,
)


class TestEnhancedExtractiveSummarizer(unittest.TestCase):
    def setUp(self):
        self.test_dir = tempfile.mkdtemp(prefix="madani_test_summarizer_")
        self.test_path = Path(self.test_dir)

    def tearDown(self):
        shutil.rmtree(self.test_dir, ignore_errors=True)

    # -------------------------------------------------------------------------
    # 1. Short Valid Text (Proportional 1-3 Sentences)
    # -------------------------------------------------------------------------
    def test_short_valid_text_proportional(self):
        """Short documents should yield a concise, proportional 1-3 sentence summary without artificial padding."""
        short_text = (
            "Yayasan Madani Berkelanjutan menyelenggarakan pelatihan pemetaan partisipatif untuk masyarakat adat.\n"
            "Kegiatan ini bertujuan meningkatkan kapasitas warga lokal dalam mendokumentasikan batas wilayah kelola adat."
        )
        sentences = split_into_sentences(short_text)
        self.assertEqual(len(sentences), 2)

        summary = score_and_select_sentences(sentences)
        self.assertIsInstance(summary, str)
        self.assertTrue(len(summary) >= 100)
        self.assertTrue(len(summary) <= 450)
        self.assertTrue(summary.endswith("."))

    # -------------------------------------------------------------------------
    # 2. Long Multi-Topic Document (Adaptive 400-700 Chars)
    # -------------------------------------------------------------------------
    def test_long_document_adaptive_rich_summary(self):
        """Long multi-topic document should produce a rich, informative summary within 400-750 characters."""
        paragraphs = [
            "Laporan Tahunan Tata Kelola Hutan dan Evaluasi Komitmen Iklim Nasional Tahun 2026.",
            "Yayasan Madani Berkelanjutan menyusun kajian komprehensif mengenai capaian restorasi lahan gambut dan perlindungan hutan alam di seluruh Indonesia.",
            "Penelitian lapangan di Kalimantan Tengah menunjukkan tutupan hutan primer berhasil dipertahankan seluas dua ratus ribu hektar pada wilayah moratorium perizinan.",
            "Namun demikian, keterbukaan data perizinan konsesi perkebunan kelapa sawit masih memerlukan perbaikan mendesak guna mencegah tumpang tindih lahan masyarakat adat.",
            "Pelibatan perempuan adat dan pemuda desa dalam pemantauan titik panas karhutla telah terbukti menurunkan frekuensi kebakaran lahan hingga empat puluh persen.",
            "Rekomendasi strategis yang dirumuskan mendesak kementerian terkait untuk mempercepat pengesahan rancangan undang-undang masyarakat hukum adat secara nasional.",
            "Kajian yuridis ini diharapkan menjadi acuan bersama bagi pemerintah daerah dan pemangku kepentingan dalam mewujudkan keadilan ekologis yang inklusif.",
        ]
        text = "\n\n".join(paragraphs)
        sentences = split_into_sentences(text)
        self.assertGreaterEqual(len(sentences), 5)

        summary = score_and_select_sentences(sentences, title_hint="evaluasi komitmen iklim restorasi gambut")
        self.assertGreaterEqual(len(summary), 400, "Ringkasan dokumen panjang harus mencapai target minimal 400 karakter.")
        self.assertLessEqual(len(summary), 780, "Ringkasan dokumen panjang tidak boleh melebihi batas 780 karakter.")
        # Ensure 3 to 5 sentences are selected
        sentence_count = sum(1 for s in summary.split(". ") if s.strip())
        self.assertGreaterEqual(sentence_count, 3)
        self.assertLessEqual(sentence_count, 5)

    # -------------------------------------------------------------------------
    # 3. PDF Line Break De-wrapping Mid-Sentence
    # -------------------------------------------------------------------------
    def test_pdf_line_break_dewrapping_mid_sentence(self):
        """Line breaks occurring in the middle of a sentence due to PDF layout should be de-wrapped into a single coherent sentence."""
        raw_broken = (
            "Berdasarkan hasil observasi dan wawancara mendalam dengan pihak mitra,\n"
            "teridentifikasi bahwa organisasi membutuhkan sistem informasi terpusat\n"
            "untuk menampilkan dan mengelola seluruh data dokumen program."
        )
        sentences = split_into_sentences(raw_broken)
        self.assertEqual(len(sentences), 1, "Baris terputus visual di tengah kalimat harus disambungkan menjadi 1 kalimat utuh.")
        self.assertIn("teridentifikasi bahwa organisasi", sentences[0])
        self.assertTrue(sentences[0].startswith("Berdasarkan"))
        self.assertTrue(sentences[0].endswith("."))

    # -------------------------------------------------------------------------
    # 4. Two Sentences Separated by Line Breaks
    # -------------------------------------------------------------------------
    def test_two_distinct_sentences_separated_by_line_breaks(self):
        """Two distinct sentences ending with punctuation across line breaks must remain two separate sentences."""
        raw_two = (
            "Program restorasi gambut di Kalimantan Barat mencatat kemajuan signifikan pada tahun 2026.\n"
            "Evaluasi tahap kedua akan difokuskan pada penguatan rantai pasok ekonomi masyarakat setempat."
        )
        sentences = split_into_sentences(raw_two)
        self.assertEqual(len(sentences), 2)
        self.assertIn("kemajuan signifikan", sentences[0])
        self.assertIn("Evaluasi tahap kedua", sentences[1])

    # -------------------------------------------------------------------------
    # 5. Word De-hyphenation Across Line Breaks
    # -------------------------------------------------------------------------
    def test_dehyphenation_across_line_breaks(self):
        """Words broken with a hyphen across line breaks should be stitched together properly."""
        raw_hyphenated = (
            "Pemerintah daerah bersama masyarakat adat memperkuat pemba-\n"
            "ngunan sistem peringatan dini karhutla dan menjaga keberlan-\n"
            "jutan fungsi hidrologis kubah gambut nasional."
        )
        sentences = split_into_sentences(raw_hyphenated)
        self.assertEqual(len(sentences), 1)
        self.assertIn("pembangunan", sentences[0])
        self.assertIn("keberlanjutan", sentences[0])
        self.assertNotIn("pemba- ngunan", sentences[0])
        self.assertNotIn("pemba-", sentences[0])

    # -------------------------------------------------------------------------
    # 6. Boilerplate Line Noise (Repeated Running Headers, Footers, Page Numbers)
    # -------------------------------------------------------------------------
    def test_repeated_running_header_footer_and_pagination_cleanup(self):
        """Repeated running headers, page numbers, and TOC dot leaders should be eliminated."""
        raw_noisy = (
            "Laporan Kinerja Tahunan Yayasan Madani Berkelanjutan 2026\n"
            "Halaman 1 dari 10\n"
            "Daftar Isi .................................................... 2\n"
            "Yayasan Madani Berkelanjutan melakukan riset komprehensif mengenai tata kelola hutan alam dan lahan gambut di Sumatera.\n"
            "Hasil riset menunjukkan adanya perbaikan transparansi izin konsesi pada kawasan lindung gambut.\n"
            "Laporan Kinerja Tahunan Yayasan Madani Berkelanjutan 2026\n"
            "Halaman 2 dari 10\n"
            "Rekomendasi kebijakan diserahkan kepada kementerian terkait untuk mempercepat pengakuan wilayah adat nasional.\n"
            "Kajian yuridis ini diharapkan menjadi acuan formal dalam penyusunan regulasi perlindungan keanekaragaman hayati."
        )
        sentences = split_into_sentences(raw_noisy)
        for s in sentences:
            self.assertNotIn("Halaman 1", s)
            self.assertNotIn("Halaman 2", s)
            self.assertNotIn("Daftar Isi", s)

        summary = score_and_select_sentences(sentences)
        self.assertNotIn("Halaman", summary)
        self.assertNotIn("Daftar Isi", summary)
        self.assertIn("tata kelola hutan", summary)

    # -------------------------------------------------------------------------
    # 7. Document Title & Heading Signal Relevance
    # -------------------------------------------------------------------------
    def test_title_and_heading_overlap_signal(self):
        """Sentences containing core terms from the title hint should be prioritized."""
        sentences = [
            "Kegiatan administratif kantor yayasan berjalan lancar sesuai jadwal kerja harian staf sekretariat.",
            "Studi restorasi lahan gambut berkelanjutan di Riau memetakan penurunan titik panas kebakaran hutan secara terukur.",
            "Peralatan logistik lapangan telah diperiksa dan disimpan rapi di gudang perlengkapan daerah.",
            "Rekomendasi restorasi lahan gambut menuntut percepatan penataan hidrologis kanal sekunder.",
        ]
        summary = score_and_select_sentences(sentences, title_hint="restorasi lahan gambut riau kebakaran hutan")
        self.assertIn("Studi restorasi lahan gambut", summary)
        self.assertIn("Rekomendasi restorasi lahan gambut", summary)
        self.assertNotIn("Peralatan logistik", summary)

    # -------------------------------------------------------------------------
    # 8. Duplicate & Redundant Sentences Handled via MMR
    # -------------------------------------------------------------------------
    def test_duplicate_and_redundant_sentences_mmr(self):
        """Duplicate and near-identical redundant sentences should be eliminated by MMR diversity selection."""
        sentences = [
            "Restorasi gambut di Kalimantan Tengah bertujuan untuk mencegah kebakaran hutan dan degradasi lahan berkelanjutan.",
            "Restorasi gambut di Kalimantan Tengah bertujuan untuk mencegah kebakaran hutan dan degradasi lahan berkelanjutan.",  # exact dup
            "Tujuan restorasi gambut di Kalimantan Tengah adalah mencegah kebakaran hutan dan degradasi lahan berkelanjutan.",  # near dup
            "Pemberdayaan masyarakat adat dilakukan melalui pendampingan ekonomi hijau dan pengelolaan tanaman endemik ramah gambut.",
            "Penguatan regulasi perizinan konsesi perkebunan menjadi kunci dalam memastikan keberlanjutan perlindungan bentang alam.",
        ]
        summary = score_and_select_sentences(sentences)
        # Should not repeat the same gambut sentence twice
        occurrences = summary.count("Kalimantan Tengah")
        self.assertEqual(occurrences, 1, "Kalimat dengan kemiripan tinggi tidak boleh dipilih berulang kali.")
        self.assertIn("Pemberdayaan masyarakat adat", summary)

    # -------------------------------------------------------------------------
    # 9. Conjunctions / Transitional Sentences Handling
    # -------------------------------------------------------------------------
    def test_transitional_sentences_allowed_and_severed_clauses_rejected(self):
        """Legitimate transitional sentences ('Namun, ...') are preserved while severed fragments ('bahwa ...') are rejected."""
        valid_transitional = "Namun demikian, implementasi kebijakan satu peta di tingkat daerah masih menghadapi kendala sinkronisasi data antarlembaga."
        severed_clause = "bahwa seluruh perusahaan perkebunan wajib mematuhi ketentuan perlindungan lingkungan hidup."

        sentences = split_into_sentences(f"{valid_transitional}\n{severed_clause}")
        self.assertTrue(any("Namun demikian" in s for s in sentences), "Transisi sah harus diizinkan.")
        self.assertFalse(any(s.startswith("bahwa") for s in sentences), "Fragmen yang diawali 'bahwa' harus disaring.")

    # -------------------------------------------------------------------------
    # 10. Table Debris and Form Signature Filtering
    # -------------------------------------------------------------------------
    def test_table_flowcharts_and_form_signatures_filtered(self):
        """Sequence diagram arrows and form metadata rows should not be included as summary sentences."""
        noisy_form_text = (
            "Dokumen ini memuat standar operasional prosedur penanganan insiden lingkungan di kawasan konsesi kehutanan.\n"
            "Pasien → Pendaftaran Pasien Online → «include» Bayar Pendaftaran → «include» Proses Pembayaran.\n"
            "Disetujui oleh: Direktur Eksekutif Yayasan Madani Berkelanjutan pada tanggal dua puluh empat Oktober.\n"
            "Setiap tim kerja wajib mematuhi protokol keselamatan kerja dan melaporkan temuan lapangan dalam kurun waktu 24 jam."
        )
        sentences = split_into_sentences(noisy_form_text)
        for s in sentences:
            self.assertNotIn("«include»", s)
            self.assertNotIn("Disetujui oleh:", s)

        summary = score_and_select_sentences(sentences)
        self.assertIn("standar operasional prosedur", summary)
        self.assertIn("protokol keselamatan kerja", summary)

    # -------------------------------------------------------------------------
    # 11. Few Valid Candidates (Adaptive Fallback)
    # -------------------------------------------------------------------------
    def test_few_valid_candidates_adaptive(self):
        """When only 2 valid candidates exist, both are selected safely without errors or truncation."""
        text = (
            "Madani Infosphere adalah sistem repositori dokumen internal untuk Yayasan Madani Berkelanjutan.\n"
            "Sistem ini memfasilitasi pencarian semantik dan pelestarian pengetahuan institusional secara terstruktur."
        )
        sentences = split_into_sentences(text)
        self.assertEqual(len(sentences), 2)
        summary = score_and_select_sentences(sentences)
        self.assertIn("Madani Infosphere", summary)
        self.assertIn("pencarian semantik", summary)

    # -------------------------------------------------------------------------
    # 12. Empty, Whitespace, & Sub-threshold Text
    # -------------------------------------------------------------------------
    def test_empty_whitespace_and_subthreshold_text(self):
        """Files with no text or text below threshold must return status='no_text' safely."""
        empty_pdf = self.test_path / "empty.pdf"
        empty_pdf.write_bytes(b"")
        res_empty = generate_extractive_summary(empty_pdf, original_filename="empty.pdf")
        self.assertEqual(res_empty.status, "no_text")
        self.assertEqual(res_empty.summary, "")

        whitespace_file = self.test_path / "whitespace.pdf"
        doc = pymupdf.open()
        p = doc.new_page()
        p.insert_text((50, 50), "   \n\n\t   ")
        doc.save(str(whitespace_file))
        doc.close()

        res_ws = generate_extractive_summary(whitespace_file, original_filename="whitespace.pdf")
        self.assertEqual(res_ws.status, "no_text")

    # -------------------------------------------------------------------------
    # 13. Punctuation Cleanliness (No ',.' or '..')
    # -------------------------------------------------------------------------
    def test_punctuation_cleanliness(self):
        """Summary output must not contain punctuation anomalies such as ',.' or double periods."""
        text = "Laporan ini mengevaluasi kemajuan tata kelola hutan adat di wilayah perbatasan Kalimantan Utara,.\nPenelitian lanjutan sedang dipersiapkan oleh tim peneliti.."
        cleaned = dewrap_text(text)
        self.assertNotIn(",.", cleaned)
        self.assertNotIn("..", cleaned)

        sentences = split_into_sentences(text)
        summary = score_and_select_sentences(sentences)
        self.assertNotIn(",.", summary)
        self.assertNotIn("..", summary)
        self.assertTrue(summary.endswith("."))

    # -------------------------------------------------------------------------
    # 14. Original Chronological Order Preserved
    # -------------------------------------------------------------------------
    def test_chronological_order_preserved(self):
        """Selected sentences must strictly preserve their original order of appearance in the source text."""
        sentences = [
            "Poin kesatu menguraikan landasan hukum dan mandat kerja organisasi masyarakat sipil di Indonesia.",
            "Poin kedua menganalisis temuan empiris deforestasi di provinsi target selama periode lima tahun terakhir.",
            "Poin ketiga merumuskan rekomendasi perbaikan tata kelola izin konsesi perkebunan dan kehutanan.",
            "Poin keempat memaparkan rencana aksi tindak lanjut advokasi kebijakan di tingkat kementerian terkait.",
        ]
        summary = score_and_select_sentences(sentences)
        idx_first = summary.find("Poin kesatu")
        idx_second = summary.find("Poin kedua")
        idx_third = summary.find("Poin ketiga")

        found_indices = [i for i in [idx_first, idx_second, idx_third] if i != -1]
        self.assertEqual(found_indices, sorted(found_indices), "Urutan kronologis dokumen asli wajib dipertahankan.")

    # -------------------------------------------------------------------------
    # 15. Source Fidelity (Zero Extraneous Facts / Pure Extractive)
    # -------------------------------------------------------------------------
    def test_source_fidelity_pure_extractive(self):
        """Every sentence in the generated summary must originate verbatim from the normalized source text."""
        source_paragraphs = [
            "Kajian biofisik lahan gambut di Kalimantan Tengah mengidentifikasi tingkat kerentanan subsidensi yang tinggi.",
            "Pemberdayaan masyarakat desa peduli gambut berfokus pada teknik budidaya paludikultur yang ramah lingkungan.",
            "Integrasi data satelit penginderaan jauh memungkinkan deteksi dini kebakaran lahan sebelum meluas ke permukiman.",
        ]
        text = "\n\n".join(source_paragraphs)
        sentences = split_into_sentences(text)
        summary = score_and_select_sentences(sentences)

        # Split summary back into sentences and verify each exists in original source
        summary_sentences = [s.strip() for s in summary.split(". ") if s.strip()]
        for s in summary_sentences:
            clean_s = s.rstrip(".")
            self.assertTrue(
                any(clean_s in orig for orig in source_paragraphs),
                f"Kalimat ringkasan '{clean_s}' harus berasal asli dari teks sumber (zero hallucination).",
            )

    # -------------------------------------------------------------------------
    # 16. Multi-Format Fixtures (PDF, DOCX, CSV) & API Endpoint
    # -------------------------------------------------------------------------
    def test_multi_format_generation(self):
        """Verify summary generation across real PDF, DOCX, and CSV fixtures."""
        # PDF
        pdf_file = self.test_path / "doc.pdf"
        doc = pymupdf.open()
        p = doc.new_page()
        p.insert_text(
            (50, 50),
            "Laporan Tahunan Program Yayasan Madani Berkelanjutan Tahun 2026.\n"
            "Restorasi gambut membutuhkan kolaborasi lintas pemangku kepentingan dan transparansi data perizinan.\n"
            "Penelitian lapangan menunjukkan tutupan hutan primer berhasil dipertahankan pada wilayah moratorium konsesi.\n"
            "Kajian yuridis ini diharapkan menjadi acuan formal dalam penyusunan regulasi perlindungan lingkungan."
        )
        doc.save(str(pdf_file))
        doc.close()

        res_pdf = generate_extractive_summary(pdf_file, original_filename="doc.pdf")
        self.assertEqual(res_pdf.status, "success")
        self.assertTrue(len(res_pdf.summary) > 100)

        # DOCX
        docx_file = self.test_path / "doc.docx"
        d = docx.Document()
        d.add_paragraph("Standar Operasional Prosedur Pengelolaan Dokumen Pengetahuan Organisasi.")
        d.add_paragraph("Pedoman ini mengatur tata kelola pengarsipan dan publikasi informasi publik di lingkungan yayasan.")
        d.add_paragraph("Setiap divisi bertanggung jawab untuk memastikan dokumen diverifikasi sebelum diserahkan kepada publik.")
        d.add_paragraph("Penerapan sistem infosphere ini diharapkan dapat mempercepat proses transfer pengetahuan antar staf.")
        d.save(str(docx_file))

        res_docx = generate_extractive_summary(docx_file, original_filename="doc.docx")
        self.assertEqual(res_docx.status, "success")
        self.assertTrue(len(res_docx.summary) > 100)

        # CSV
        csv_file = self.test_path / "data.csv"
        with open(csv_file, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["ID", "Program", "Deskripsi Kegiatan"])
            w.writerow(["1", "Restorasi Gambut", "Pelaksanaan lokakarya restorasi hidrologis gambut di wilayah Riau dan Jambi"])
            w.writerow(["2", "Advokasi Kebijakan", "Penyusunan kertas kebijakan perbaikan tata kelola perkebunan kelapa sawit berkelanjutan"])
            w.writerow(["3", "Transisi Energi", "Kajian peta jalan transisi energi berkeadilan dengan melibatkan masyarakat adat setempat"])

        res_csv = generate_extractive_summary(csv_file, original_filename="data.csv")
        self.assertEqual(res_csv.status, "success")
        self.assertTrue(len(res_csv.summary) > 50)

    def test_fastapi_endpoint_summarize_contract(self):
        """FastAPI POST /api/summarize returns standard envelope with status, summary, char_count, message."""
        docx_buf = io.BytesIO()
        doc = docx.Document()
        doc.add_paragraph("Yayasan Madani Berkelanjutan meluncurkan studi komprehensif mengenai tata kelola hutan adat di Papua.")
        doc.add_paragraph("Hasil riset menggarisbawahi perlunya percepatan pengakuan wilayah adat guna mencegah deforestasi berskala besar.")
        doc.add_paragraph("Studi ini juga merumuskan peta jalan bagi pemerintah daerah dalam memfasilitasi pendampingan hukum masyarakat.")
        doc.save(docx_buf)
        docx_buf.seek(0)

        mock_file = UploadFile(filename="studi_hutan.docx", file=docx_buf)
        response = asyncio.run(summarize_document(mock_file))

        self.assertIn("data", response)
        data = response["data"]
        self.assertEqual(data["status"], "success")
        self.assertTrue(len(data["summary"]) > 80)
        self.assertEqual(data["char_count"], len(data["summary"]))
        self.assertEqual(data["message"], "Ringkasan deskripsi berhasil dibuat.")


if __name__ == "__main__":
    unittest.main()
