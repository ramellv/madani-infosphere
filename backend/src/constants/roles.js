'use strict';

/**
 * constants/roles.js
 * Role ID definitions as established in schema.sql and seed.sql.
 * Authorization must strictly check role_id, never role_name or division_id.
 */

const ROLE_ID = Object.freeze({
  ADMIN: 1,
  STAFF: 2,
});

const ROLE_NAME = Object.freeze({
  [ROLE_ID.ADMIN]: 'Admin',
  [ROLE_ID.STAFF]: 'Staff',
});

module.exports = {
  ROLE_ID,
  ROLE_NAME,
};
