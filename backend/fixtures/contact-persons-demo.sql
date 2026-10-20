-- ==============================================================================
-- FIXTURE / DATA DEMONSTRASI: Contact Persons (Pengujian Modul 4B)
--
-- PERINGATAN:
-- Berkas ini adalah data fixture demonstrasi terpisah untuk keperluan testing & QA.
-- BUKAN bagian dari seed.sql utama Madani Infosphere.
-- Jangan jalankan berkas ini pada database produksi.
-- ==============================================================================

INSERT INTO contact_persons (contact_id, user_id, name, organization, position, email, phone) VALUES
  (1, 1, 'Dr. Siti Nurhaliza', 'Pusat Studi Sawit Berkelanjutan', 'Peneliti Utama Kebijakan Lahan', 'siti.nurhaliza@sawitberkelanjutan.or.id', '+6281234567890'),
  (2, 1, 'Bambang Sudarsono, M.Si.', 'Kementerian Lingkungan Hidup dan Kehutanan', 'Sub-Koordinator Inventarisasi Gambut', 'bambang.sudarsono@menlhk.go.id', '+6281122334455'),
  (3, 1, 'Dewi Sartika', 'Koalisi Masyarakat Sipil untuk Hutan Hijau', 'Direktur Eksekutif', 'dewi.sartika@hutanlestari.org', '+6285678901234');
