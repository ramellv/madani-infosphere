'use strict';

/**
 * constants/permissions.js
 * Module definitions and Staff Division-Section authorization matrix (Module 4A).
 *
 * Rules:
 * - Admin (role_id: 1) has universal authorization across all modules and sections.
 * - Staff (role_id: 2) upload authorization is strictly governed by their division_id.
 * - Program:
 *     Div 1 (Tim Hutan dan Iklim)           -> Section 1 (Hutan dan Iklim)
 *     Div 2 (Tim Komoditas Berkelanjutan)   -> Section 2 (Komoditas Berkelanjutan)
 *     Div 3 (Tim Pembangunan Hijau)         -> Section 3 (Pembangunan Hijau)
 *     Div 4 (Tim Bio Energi)                -> Section 4 (Bio Energi)
 * - SOP & Guidelines:
 *     Div 5 (Keuangan)                      -> Section 8 (Keuangan)
 *     Div 6 (General Affair)                -> Section 9 (HRGA)
 *     Div 8 (Human Resources)               -> Section 9 (HRGA)
 *     Div 7 (Komunikasi)                    -> Section 10 (Komunikasi)
 * - Knowledge Center:
 *     Div 7 (Komunikasi)                    -> Section 6 (Media dan Komunikasi)
 *     Div 9 (Knowledge Management)          -> Section 5 (Publikasi), Section 7 (Riset dan Laporan), Section 11 (Publikasi Eksternal)
 * - Direksi:
 *     Div 10 (Direksi)                      -> [] (Read-only)
 */

const ALLOWED_MODULES = Object.freeze(['program', 'knowledge_center', 'sop']);

const DIVISION_SECTION_PERMISSIONS = Object.freeze({
  1: [1],
  2: [2],
  3: [3],
  4: [4],
  5: [8],
  6: [9],
  7: [6, 10],
  8: [9],
  9: [5, 7, 11],
  10: [],
});

module.exports = {
  ALLOWED_MODULES,
  DIVISION_SECTION_PERMISSIONS,
};
