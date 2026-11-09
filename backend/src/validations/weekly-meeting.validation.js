'use strict';

/**
 * validations/weekly-meeting.validation.js
 * Input validation schemas and helpers for Weekly Meeting endpoints (Module 7).
 */

const { AppError } = require('../middleware/errorHandler');

/**
 * Validates date string in YYYY-MM-DD format and checks if it's a real calendar date.
 *
 * @param {string} dateStr
 * @returns {boolean}
 */
function isValidDateString(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  const dateObj = new Date(year, month - 1, day);
  return (
    dateObj.getFullYear() === year &&
    dateObj.getMonth() === month - 1 &&
    dateObj.getDate() === day
  );
}

/**
 * Validates payload for creating a new weekly meeting.
 *
 * @param {object} body
 * @throws {AppError} if validation fails
 */
function validateCreateMeeting(body) {
  const errors = [];

  if (!body.meeting_date || String(body.meeting_date).trim() === '') {
    errors.push({ field: 'meeting_date', message: 'Tanggal pertemuan wajib diisi.' });
  } else if (!isValidDateString(String(body.meeting_date).trim())) {
    errors.push({
      field: 'meeting_date',
      message: 'Format tanggal pertemuan tidak valid (harus YYYY-MM-DD dan tanggal kalender valid).',
    });
  }

  if (!body.agenda || String(body.agenda).trim() === '') {
    errors.push({ field: 'agenda', message: 'Agenda pertemuan wajib diisi.' });
  } else if (String(body.agenda).length > 5000) {
    errors.push({ field: 'agenda', message: 'Agenda pertemuan maksimal 5000 karakter.' });
  }

  if (!body.summary || String(body.summary).trim() === '') {
    errors.push({ field: 'summary', message: 'Ringkasan/notulen pertemuan wajib diisi.' });
  } else if (String(body.summary).trim().length < 10) {
    errors.push({ field: 'summary', message: 'Ringkasan/notulen pertemuan minimal 10 karakter.' });
  } else if (String(body.summary).length > 10000) {
    errors.push({ field: 'summary', message: 'Ringkasan/notulen maksimal 10000 karakter.' });
  }

  if (errors.length > 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'Validasi pembuatan weekly meeting gagal.', errors);
  }
}

/**
 * Validates payload for updating an existing weekly meeting.
 *
 * @param {object} body
 * @throws {AppError} if validation fails
 */
function validateUpdateMeeting(body) {
  const errors = [];

  if (body.meeting_date !== undefined) {
    if (String(body.meeting_date).trim() === '') {
      errors.push({ field: 'meeting_date', message: 'Tanggal pertemuan tidak boleh kosong.' });
    } else if (!isValidDateString(String(body.meeting_date).trim())) {
      errors.push({
        field: 'meeting_date',
        message: 'Format tanggal pertemuan tidak valid (harus YYYY-MM-DD dan tanggal kalender valid).',
      });
    }
  }

  if (body.agenda !== undefined) {
    if (body.agenda === null || String(body.agenda).trim() === '') {
      errors.push({ field: 'agenda', message: 'Agenda pertemuan tidak boleh kosong.' });
    } else if (String(body.agenda).length > 5000) {
      errors.push({ field: 'agenda', message: 'Agenda pertemuan maksimal 5000 karakter.' });
    }
  }

  if (body.summary !== undefined) {
    if (body.summary === null || String(body.summary).trim() === '') {
      errors.push({ field: 'summary', message: 'Ringkasan/notulen pertemuan tidak boleh kosong.' });
    } else if (String(body.summary).trim().length < 10) {
      errors.push({ field: 'summary', message: 'Ringkasan/notulen pertemuan minimal 10 karakter.' });
    } else if (String(body.summary).length > 10000) {
      errors.push({ field: 'summary', message: 'Ringkasan/notulen maksimal 10000 karakter.' });
    }
  }

  let deletePhotoIds = [];
  if (body.delete_photo_ids !== undefined && body.delete_photo_ids !== null) {
    let raw = body.delete_photo_ids;
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch {
        raw = [raw];
      }
    }
    if (Array.isArray(raw)) {
      for (const id of raw) {
        const parsed = parseInt(id, 10);
        if (Number.isInteger(parsed) && parsed > 0) {
          deletePhotoIds.push(parsed);
        } else {
          errors.push({ field: 'delete_photo_ids', message: `ID foto '${id}' tidak valid.` });
        }
      }
    } else {
      errors.push({ field: 'delete_photo_ids', message: 'delete_photo_ids harus berupa array ID foto.' });
    }
  }

  if (errors.length > 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'Validasi pembaruan weekly meeting gagal.', errors);
  }

  return {
    deletePhotoIds: [...new Set(deletePhotoIds)],
  };
}

module.exports = {
  isValidDateString,
  validateCreateMeeting,
  validateUpdateMeeting,
};
