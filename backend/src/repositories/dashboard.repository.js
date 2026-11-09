'use strict';

/**
 * repositories/dashboard.repository.js
 * Parameterized aggregation queries for Dashboard metrics.
 */

const pool = require('../db/pool');

/**
 * Aggregates statistics for Dashboard metric cards based on real database records.
 *
 * @returns {Promise<object>}
 */
async function getStats() {
  const [
    [[wm]],
    [[secProg]],
    [[docProg]],
    [[docKc]],
    [[docSop]],
    [[cp]],
  ] = await Promise.all([
    pool.query('SELECT COUNT(*) AS total FROM weekly_meetings'),
    pool.query("SELECT COUNT(*) AS total FROM sections WHERE module = 'program'"),
    pool.query("SELECT COUNT(*) AS total FROM documents WHERE module = 'program' AND deleted_at IS NULL"),
    pool.query("SELECT COUNT(*) AS total FROM documents WHERE module = 'knowledge_center' AND deleted_at IS NULL"),
    pool.query("SELECT COUNT(*) AS total FROM documents WHERE module = 'sop' AND deleted_at IS NULL"),
    pool.query('SELECT COUNT(*) AS total FROM contact_persons'),
  ]);

  return {
    whats_up_count: Number(wm?.total || 0),
    program_inisiatif_count: Number(secProg?.total || 0),
    program_doc_count: Number(docProg?.total || 0),
    knowledge_center_count: Number(docKc?.total || 0),
    sop_doc_count: Number(docSop?.total || 0),
    contacts_count: Number(cp?.total || 0),
  };
}

module.exports = {
  getStats,
};
