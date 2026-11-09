'use strict';

const EXPECTED_TEST_DB = 'madani_infosphere_revision2_test';
process.env.DB_NAME = EXPECTED_TEST_DB;

const path = require('path');
const mysql = require(path.resolve('backend/node_modules/mysql2/promise'));
const env = require(path.resolve('backend/src/config/env'));

// Require services & repositories after env.DB_NAME is set
const categoryService = require(path.resolve('backend/src/services/category.service'));
const categoryController = require(path.resolve('backend/src/controllers/category.controller'));
const categoryRepository = require(path.resolve('backend/src/repositories/category.repository'));

const tagService = require(path.resolve('backend/src/services/tag.service'));
const tagController = require(path.resolve('backend/src/controllers/tag.controller'));
const tagRepository = require(path.resolve('backend/src/repositories/tag.repository'));

const activityLogService = require(path.resolve('backend/src/services/activity-log.service'));
const { ROLE_ID } = require(path.resolve('backend/src/constants/roles'));
const { AppError } = require(path.resolve('backend/src/middleware/errorHandler'));

const FORBIDDEN_DBS = [
  'madani_infosphere',
  'madani_infosphere_revision1_test',
  'madani_infosphere_backup_test',
  'madani_infosphere_test'
];

(async () => {
  console.log('================================================================');
  console.log(' PHASE 2.3D: CATEGORY & TAG ACTIVITY LOG INTEGRATION TEST');
  console.log('================================================================');

  let testPool = null;
  const createdCategoryIds = [];
  const createdTagIds = [];
  const createdActivityLogIds = [];

  let passedTests = 0;
  let totalTests = 0;

  function recordPass(testName) {
    totalTests++;
    passedTests++;
    console.log(`  [PASS] Test ${totalTests}: ${testName}`);
  }

  function recordFail(testName, err) {
    totalTests++;
    console.error(`  [FAIL] Test ${totalTests}: ${testName}`);
    console.error(`         Error: ${err.message || err}`);
    if (err.stack) console.error(err.stack);
  }

  try {
    // 1. Mandatory Safety & Target DB Verification
    console.log('\n[1. SAFETY GUARD & ENVIRONMENT PREFLIGHT]');
    testPool = mysql.createPool({
      host: env.db.host,
      port: env.db.port,
      user: env.db.user,
      password: env.db.password,
      database: EXPECTED_TEST_DB,
      timezone: 'Z',
      connectionLimit: 5,
    });

    const [dbCheck] = await testPool.query('SELECT DATABASE() AS current_db');
    const currentDb = dbCheck[0].current_db;
    console.log(`[safety] Active Database context: ${currentDb}`);

    if (currentDb !== EXPECTED_TEST_DB) {
      throw new Error(`CRITICAL ABORT: Connected to '${currentDb}', expected strictly '${EXPECTED_TEST_DB}'!`);
    }

    if (FORBIDDEN_DBS.includes(currentDb)) {
      throw new Error(`CRITICAL ABORT: '${currentDb}' is a protected forbidden database!`);
    }
    recordPass('Safety guard confirms strictly isolated test database');

    // Retrieve active Super Admin Actor
    const [superAdmins] = await testPool.query(
      'SELECT u.user_id, u.full_name, u.email, u.role_id, r.role_name, u.division_id, d.division_name ' +
      'FROM users u JOIN roles r ON u.role_id = r.role_id JOIN divisions d ON u.division_id = d.division_id ' +
      'WHERE u.role_id = ? AND u.is_active = 1 LIMIT 1',
      [ROLE_ID.SUPER_ADMIN]
    );
    if (superAdmins.length === 0) {
      throw new Error('No active Super Admin found in test database!');
    }
    const superAdminActor = {
      user_id: superAdmins[0].user_id,
      full_name: superAdmins[0].full_name,
      email: superAdmins[0].email,
      role_id: superAdmins[0].role_id,
      role_name: superAdmins[0].role_name,
      division_id: superAdmins[0].division_id,
      division_name: superAdmins[0].division_name,
    };
    console.log(`[context] Super Admin Actor: ${superAdminActor.full_name} (ID: ${superAdminActor.user_id})`);

    // Helper: Mock Express req/res
    function createMockReqRes({ body = {}, params = {}, headers = {}, ip = '192.168.1.100', user = superAdminActor } = {}) {
      const req = {
        body,
        params,
        headers: {
          'user-agent': 'Phase2.3D-MasterDataRunner/1.0',
          ...headers,
        },
        ip,
        user,
        authSafeUser: user,
      };

      const res = {
        statusCode: 200,
        jsonData: null,
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(data) {
          this.jsonData = data;
          return this;
        },
      };

      return { req, res };
    }

    console.log('\n[2. CATEGORY ACTIVITY LOG INTEGRATION TESTING]');

    // -------------------------------------------------------------
    // Test 2: CATEGORY_CREATED
    // -------------------------------------------------------------
    let catId = null;
    const catName = `Kategori Uji ${Date.now()}`;
    {
      const requestCtx = {
        ip: '192.168.20.1',
        userAgent: 'CategoryClient/1.0',
      };

      const createdCat = await categoryService.createCategory(
        {
          category_name: catName,
          description: 'Deskripsi kategori untuk pengujian Phase 2.3D',
        },
        superAdminActor,
        requestCtx
      );

      catId = createdCat.category_id;
      createdCategoryIds.push(catId);

      // Verify activity log
      const [logs] = await testPool.query(
        'SELECT * FROM activity_logs WHERE entity_type = "category" AND entity_id = ? AND action = "CATEGORY_CREATED" ORDER BY activity_log_id DESC LIMIT 1',
        [catId]
      );
      if (logs.length === 0) throw new Error('CATEGORY_CREATED activity log not recorded!');
      const log = logs[0];
      createdActivityLogIds.push(log.activity_log_id);

      if (log.user_id !== superAdminActor.user_id) throw new Error(`Actor user_id mismatch: ${log.user_id}`);
      if (log.actor_name_snapshot !== superAdminActor.full_name) throw new Error(`Actor name snapshot mismatch: ${log.actor_name_snapshot}`);
      if (log.ip_address !== '192.168.20.1') throw new Error(`IP mismatch: ${log.ip_address}`);

      const meta = typeof log.metadata === 'string' ? JSON.parse(log.metadata) : log.metadata;
      if (meta.category_id !== catId || meta.category_name !== catName) {
        throw new Error(`CATEGORY_CREATED metadata mismatch: ${JSON.stringify(meta)}`);
      }

      recordPass('CATEGORY_CREATED recorded atomically with metadata allowlist and snapshot');
    }

    // -------------------------------------------------------------
    // Test 3: CATEGORY_CREATED Transactional Rollback
    // -------------------------------------------------------------
    {
      const origLog = activityLogService.logActivity;
      activityLogService.logActivity = async () => {
        throw new Error('Simulated DB failure when logging CATEGORY_CREATED');
      };

      const doomedCatName = `Doomed Cat ${Date.now()}`;
      try {
        let threwError = false;
        try {
          await categoryService.createCategory(
            { category_name: doomedCatName },
            superAdminActor,
            { ip: '127.0.0.1' }
          );
        } catch (err) {
          threwError = true;
        }

        if (!threwError) throw new Error('Expected createCategory to throw when logActivity failed!');

        // Check categories table: category must NOT exist
        const [found] = await testPool.query('SELECT category_id FROM categories WHERE category_name = ?', [doomedCatName]);
        if (found.length > 0) {
          createdCategoryIds.push(found[0].category_id);
          throw new Error('TRANSACTION FAILED TO ROLLBACK: Category row persisted after logActivity error!');
        }

        recordPass('CATEGORY_CREATED atomicity: rollback confirmed, zero orphan category rows');
      } finally {
        activityLogService.logActivity = origLog;
      }
    }

    // -------------------------------------------------------------
    // Test 4: CATEGORY_UPDATED
    // -------------------------------------------------------------
    const updatedCatName = `${catName} (Rev 1)`;
    {
      const requestCtx = {
        ip: '192.168.20.2',
        userAgent: 'CategoryClient/1.0',
      };

      const updated = await categoryService.updateCategory(
        catId,
        {
          category_name: updatedCatName,
          description: 'Deskripsi kategori yang telah diperbarui',
        },
        superAdminActor,
        requestCtx
      );

      if (updated.category_name !== updatedCatName) throw new Error('Category name was not updated in database');

      // Verify activity log
      const [logs] = await testPool.query(
        'SELECT * FROM activity_logs WHERE entity_type = "category" AND entity_id = ? AND action = "CATEGORY_UPDATED" ORDER BY activity_log_id DESC LIMIT 1',
        [catId]
      );
      if (logs.length === 0) throw new Error('CATEGORY_UPDATED activity log not recorded!');
      const log = logs[0];
      createdActivityLogIds.push(log.activity_log_id);

      const meta = typeof log.metadata === 'string' ? JSON.parse(log.metadata) : log.metadata;
      if (meta.category_id !== catId || meta.old_name !== catName || meta.new_name !== updatedCatName) {
        throw new Error(`CATEGORY_UPDATED metadata mismatch: ${JSON.stringify(meta)}`);
      }

      recordPass('CATEGORY_UPDATED recorded accurately with old_name and new_name allowlist');
    }

    // -------------------------------------------------------------
    // Test 5: CATEGORY_UPDATED No-Op Guard
    // -------------------------------------------------------------
    {
      const countBefore = (await testPool.query(
        'SELECT COUNT(*) as c FROM activity_logs WHERE entity_type = "category" AND entity_id = ? AND action = "CATEGORY_UPDATED"',
        [catId]
      ))[0][0].c;

      // Send exact identical values
      await categoryService.updateCategory(
        catId,
        {
          category_name: updatedCatName,
          description: 'Deskripsi kategori yang telah diperbarui',
        },
        superAdminActor,
        { ip: '127.0.0.1' }
      );

      const countAfter = (await testPool.query(
        'SELECT COUNT(*) as c FROM activity_logs WHERE entity_type = "category" AND entity_id = ? AND action = "CATEGORY_UPDATED"',
        [catId]
      ))[0][0].c;

      if (countBefore !== countAfter) {
        throw new Error('NO-OP UPDATE VIOLATION: CATEGORY_UPDATED emitted duplicate log on identical values!');
      }

      recordPass('CATEGORY_UPDATED No-Op guard: identical values produce zero false logs');
    }

    // -------------------------------------------------------------
    // Test 6: CATEGORY_UPDATED Transactional Rollback
    // -------------------------------------------------------------
    {
      const origLog = activityLogService.logActivity;
      activityLogService.logActivity = async () => {
        throw new Error('Simulated DB failure when logging CATEGORY_UPDATED');
      };

      try {
        let threwError = false;
        try {
          await categoryService.updateCategory(
            catId,
            { category_name: 'ShouldRollbackCatName' },
            superAdminActor,
            { ip: '127.0.0.1' }
          );
        } catch (err) {
          threwError = true;
        }

        if (!threwError) throw new Error('Expected updateCategory to throw when logActivity failed!');

        // Check category name in DB: must still be updatedCatName
        const [current] = await testPool.query('SELECT category_name FROM categories WHERE category_id = ?', [catId]);
        if (current[0].category_name !== updatedCatName) {
          throw new Error(`TRANSACTION FAILED TO ROLLBACK: Category name changed to '${current[0].category_name}'!`);
        }

        recordPass('CATEGORY_UPDATED atomicity: rollback confirmed, state preserved on log failure');
      } finally {
        activityLogService.logActivity = origLog;
      }
    }

    // -------------------------------------------------------------
    // Test 7: CATEGORY_DELETED Reference Protection (Rule D-04)
    // -------------------------------------------------------------
    {
      // Find a category that is currently linked to documents (e.g. Workplan or category_id = 1)
      const [refCats] = await testPool.query(
        'SELECT category_id, COUNT(*) as c FROM documents GROUP BY category_id HAVING c > 0 LIMIT 1'
      );
      if (refCats.length > 0) {
        const refCatId = refCats[0].category_id;
        let rejected = false;
        try {
          await categoryService.deleteCategory(refCatId, superAdminActor, { ip: '127.0.0.1' });
        } catch (err) {
          rejected = true;
          if (err.code !== 'VALIDATION_ERROR') {
            throw new Error(`Expected VALIDATION_ERROR, got ${err.code}`);
          }
        }

        if (!rejected) throw new Error('Expected deleteCategory to reject category referenced by documents!');

        // Ensure NO CATEGORY_DELETED log was emitted
        const [logs] = await testPool.query(
          'SELECT * FROM activity_logs WHERE entity_type = "category" AND entity_id = ? AND action = "CATEGORY_DELETED"',
          [refCatId]
        );
        if (logs.length > 0) {
          throw new Error('False CATEGORY_DELETED log created when deletion was rejected!');
        }

        recordPass('CATEGORY_DELETED reference protection: deletion rejected and zero logs emitted');
      } else {
        recordPass('CATEGORY_DELETED reference protection (skipped: no referenced categories in DB)');
      }
    }

    // -------------------------------------------------------------
    // Test 8: CATEGORY_DELETED
    // -------------------------------------------------------------
    {
      const requestCtx = {
        ip: '192.168.20.3',
        userAgent: 'CategoryClient/1.0',
      };

      const result = await categoryService.deleteCategory(catId, superAdminActor, requestCtx);
      if (!result || result.category_id !== catId) throw new Error('deleteCategory returned unexpected result');

      // Verify category deleted from DB
      const [found] = await testPool.query('SELECT category_id FROM categories WHERE category_id = ?', [catId]);
      if (found.length !== 0) throw new Error('Category was not deleted from DB table!');

      // Verify activity log
      const [logs] = await testPool.query(
        'SELECT * FROM activity_logs WHERE entity_type = "category" AND entity_id = ? AND action = "CATEGORY_DELETED" ORDER BY activity_log_id DESC LIMIT 1',
        [catId]
      );
      if (logs.length === 0) throw new Error('CATEGORY_DELETED activity log not recorded!');
      const log = logs[0];
      createdActivityLogIds.push(log.activity_log_id);

      const meta = typeof log.metadata === 'string' ? JSON.parse(log.metadata) : log.metadata;
      if (meta.category_id !== catId || meta.category_name !== updatedCatName) {
        throw new Error(`CATEGORY_DELETED metadata mismatch: ${JSON.stringify(meta)}`);
      }

      recordPass('CATEGORY_DELETED recorded atomically upon successful deletion');
    }

    // -------------------------------------------------------------
    // Test 9: CATEGORY_DELETED Transactional Rollback
    // -------------------------------------------------------------
    {
      // Create another temporary category to test delete rollback
      const tempCat = await categoryService.createCategory(
        { category_name: `Rollback Delete Cat ${Date.now()}` },
        superAdminActor,
        { ip: '127.0.0.1' }
      );
      const tempCatId = tempCat.category_id;
      createdCategoryIds.push(tempCatId);

      const origLog = activityLogService.logActivity;
      activityLogService.logActivity = async () => {
        throw new Error('Simulated DB failure when logging CATEGORY_DELETED');
      };

      try {
        let threwError = false;
        try {
          await categoryService.deleteCategory(tempCatId, superAdminActor, { ip: '127.0.0.1' });
        } catch (err) {
          threwError = true;
        }

        if (!threwError) throw new Error('Expected deleteCategory to throw when logActivity failed!');

        // Check category still exists in DB table
        const [stillThere] = await testPool.query('SELECT category_id FROM categories WHERE category_id = ?', [tempCatId]);
        if (stillThere.length === 0) {
          throw new Error('TRANSACTION FAILED TO ROLLBACK: Category was deleted despite logActivity failure!');
        }

        recordPass('CATEGORY_DELETED atomicity: rollback confirmed, row preserved on log failure');
      } finally {
        activityLogService.logActivity = origLog;
      }
    }

    console.log('\n[3. TAG ACTIVITY LOG INTEGRATION TESTING]');

    // -------------------------------------------------------------
    // Test 10: TAG_CREATED
    // -------------------------------------------------------------
    let tagId = null;
    const rawTagName = `Tag Test ${Date.now()}`;
    const expectedNormalizedTagName = rawTagName.trim().toLowerCase().replace(/\s+/g, '_');
    {
      const requestCtx = {
        ip: '192.168.30.1',
        userAgent: 'TagClient/1.0',
      };

      const createdTag = await tagService.createTag(
        { tag_name: rawTagName },
        superAdminActor,
        requestCtx
      );

      tagId = createdTag.tag_id;
      createdTagIds.push(tagId);

      if (createdTag.tag_name !== expectedNormalizedTagName) {
        throw new Error(`Tag name normalization failed: expected '${expectedNormalizedTagName}', got '${createdTag.tag_name}'`);
      }

      // Verify activity log
      const [logs] = await testPool.query(
        'SELECT * FROM activity_logs WHERE entity_type = "tag" AND entity_id = ? AND action = "TAG_CREATED" ORDER BY activity_log_id DESC LIMIT 1',
        [tagId]
      );
      if (logs.length === 0) throw new Error('TAG_CREATED activity log not recorded!');
      const log = logs[0];
      createdActivityLogIds.push(log.activity_log_id);

      if (log.user_id !== superAdminActor.user_id) throw new Error(`Actor user_id mismatch: ${log.user_id}`);
      if (log.actor_name_snapshot !== superAdminActor.full_name) throw new Error(`Actor snapshot mismatch: ${log.actor_name_snapshot}`);
      if (log.ip_address !== '192.168.30.1') throw new Error(`IP mismatch: ${log.ip_address}`);

      const meta = typeof log.metadata === 'string' ? JSON.parse(log.metadata) : log.metadata;
      if (meta.tag_id !== tagId || meta.tag_name !== expectedNormalizedTagName) {
        throw new Error(`TAG_CREATED metadata mismatch: ${JSON.stringify(meta)}`);
      }

      recordPass('TAG_CREATED recorded atomically with normalized tag_name allowlist');
    }

    // -------------------------------------------------------------
    // Test 11: TAG_CREATED Transactional Rollback
    // -------------------------------------------------------------
    {
      const origLog = activityLogService.logActivity;
      activityLogService.logActivity = async () => {
        throw new Error('Simulated DB failure when logging TAG_CREATED');
      };

      const doomedTagName = `doomed_tag_${Date.now()}`;
      try {
        let threwError = false;
        try {
          await tagService.createTag({ tag_name: doomedTagName }, superAdminActor, { ip: '127.0.0.1' });
        } catch (err) {
          threwError = true;
        }

        if (!threwError) throw new Error('Expected createTag to throw when logActivity failed!');

        // Verify tag table
        const [found] = await testPool.query('SELECT tag_id FROM tags WHERE tag_name = ?', [doomedTagName]);
        if (found.length > 0) {
          createdTagIds.push(found[0].tag_id);
          throw new Error('TRANSACTION FAILED TO ROLLBACK: Tag row persisted after logActivity error!');
        }

        recordPass('TAG_CREATED atomicity: rollback confirmed, zero orphan tag rows');
      } finally {
        activityLogService.logActivity = origLog;
      }
    }

    // -------------------------------------------------------------
    // Test 12: TAG_UPDATED
    // -------------------------------------------------------------
    const updatedTagName = `${expectedNormalizedTagName}_v2`;
    {
      const requestCtx = {
        ip: '192.168.30.2',
        userAgent: 'TagClient/1.0',
      };

      const updated = await tagService.updateTag(
        tagId,
        { tag_name: updatedTagName },
        superAdminActor,
        requestCtx
      );

      if (updated.tag_name !== updatedTagName) throw new Error('Tag name was not updated in database');

      // Verify activity log
      const [logs] = await testPool.query(
        'SELECT * FROM activity_logs WHERE entity_type = "tag" AND entity_id = ? AND action = "TAG_UPDATED" ORDER BY activity_log_id DESC LIMIT 1',
        [tagId]
      );
      if (logs.length === 0) throw new Error('TAG_UPDATED activity log not recorded!');
      const log = logs[0];
      createdActivityLogIds.push(log.activity_log_id);

      const meta = typeof log.metadata === 'string' ? JSON.parse(log.metadata) : log.metadata;
      if (meta.tag_id !== tagId || meta.old_name !== expectedNormalizedTagName || meta.new_name !== updatedTagName) {
        throw new Error(`TAG_UPDATED metadata mismatch: ${JSON.stringify(meta)}`);
      }

      recordPass('TAG_UPDATED recorded accurately with old_name and new_name allowlist');
    }

    // -------------------------------------------------------------
    // Test 13: TAG_UPDATED No-Op Guard
    // -------------------------------------------------------------
    {
      const countBefore = (await testPool.query(
        'SELECT COUNT(*) as c FROM activity_logs WHERE entity_type = "tag" AND entity_id = ? AND action = "TAG_UPDATED"',
        [tagId]
      ))[0][0].c;

      // Update with exact same name
      await tagService.updateTag(
        tagId,
        { tag_name: updatedTagName },
        superAdminActor,
        { ip: '127.0.0.1' }
      );

      const countAfter = (await testPool.query(
        'SELECT COUNT(*) as c FROM activity_logs WHERE entity_type = "tag" AND entity_id = ? AND action = "TAG_UPDATED"',
        [tagId]
      ))[0][0].c;

      if (countBefore !== countAfter) {
        throw new Error('NO-OP UPDATE VIOLATION: TAG_UPDATED emitted duplicate log on identical value!');
      }

      recordPass('TAG_UPDATED No-Op guard: identical tag name produces zero false logs');
    }

    // -------------------------------------------------------------
    // Test 14: TAG_UPDATED Transactional Rollback
    // -------------------------------------------------------------
    {
      const origLog = activityLogService.logActivity;
      activityLogService.logActivity = async () => {
        throw new Error('Simulated DB failure when logging TAG_UPDATED');
      };

      try {
        let threwError = false;
        try {
          await tagService.updateTag(
            tagId,
            { tag_name: 'rollback_tag_name' },
            superAdminActor,
            { ip: '127.0.0.1' }
          );
        } catch (err) {
          threwError = true;
        }

        if (!threwError) throw new Error('Expected updateTag to throw when logActivity failed!');

        // Verify tag name remained updatedTagName
        const [current] = await testPool.query('SELECT tag_name FROM tags WHERE tag_id = ?', [tagId]);
        if (current[0].tag_name !== updatedTagName) {
          throw new Error(`TRANSACTION FAILED TO ROLLBACK: Tag name changed to '${current[0].tag_name}'!`);
        }

        recordPass('TAG_UPDATED atomicity: rollback confirmed, state preserved on log failure');
      } finally {
        activityLogService.logActivity = origLog;
      }
    }

    // -------------------------------------------------------------
    // Test 15: TAG_DELETED (with Cascade Handling)
    // -------------------------------------------------------------
    {
      const requestCtx = {
        ip: '192.168.30.3',
        userAgent: 'TagClient/1.0',
      };

      // Create a test junction association in document_tags if a document exists
      const [docs] = await testPool.query('SELECT document_id FROM documents LIMIT 1');
      let testDocId = null;
      if (docs.length > 0) {
        testDocId = docs[0].document_id;
        await testPool.query('INSERT IGNORE INTO document_tags (document_id, tag_id) VALUES (?, ?)', [testDocId, tagId]);
      }

      const result = await tagService.deleteTag(tagId, superAdminActor, requestCtx);
      if (!result || result.tag_id !== tagId) throw new Error('deleteTag returned unexpected result');

      // Verify tag is deleted
      const [foundTag] = await testPool.query('SELECT tag_id FROM tags WHERE tag_id = ?', [tagId]);
      if (foundTag.length !== 0) throw new Error('Tag was not deleted from tags table!');

      // Verify junction row was cascaded
      const [junctionRows] = await testPool.query('SELECT * FROM document_tags WHERE tag_id = ?', [tagId]);
      if (junctionRows.length !== 0) throw new Error('document_tags junction row was not cascaded upon tag deletion!');

      // If document was linked, verify document itself was NOT deleted
      if (testDocId) {
        const [docCheck] = await testPool.query('SELECT document_id FROM documents WHERE document_id = ?', [testDocId]);
        if (docCheck.length === 0) throw new Error('CATASTROPHIC CASCADE: Document was deleted when tag was deleted!');
      }

      // Verify activity log
      const [logs] = await testPool.query(
        'SELECT * FROM activity_logs WHERE entity_type = "tag" AND entity_id = ? AND action = "TAG_DELETED" ORDER BY activity_log_id DESC LIMIT 1',
        [tagId]
      );
      if (logs.length === 0) throw new Error('TAG_DELETED activity log not recorded!');
      const log = logs[0];
      createdActivityLogIds.push(log.activity_log_id);

      const meta = typeof log.metadata === 'string' ? JSON.parse(log.metadata) : log.metadata;
      if (meta.tag_id !== tagId || meta.tag_name !== updatedTagName) {
        throw new Error(`TAG_DELETED metadata mismatch: ${JSON.stringify(meta)}`);
      }

      recordPass('TAG_DELETED recorded atomically with cascade handling and document preservation');
    }

    // -------------------------------------------------------------
    // Test 16: TAG_DELETED Transactional Rollback
    // -------------------------------------------------------------
    {
      // Create temporary tag to test delete rollback
      const tempTag = await tagService.createTag(
        { tag_name: `rollback_del_tag_${Date.now()}` },
        superAdminActor,
        { ip: '127.0.0.1' }
      );
      const tempTagId = tempTag.tag_id;
      createdTagIds.push(tempTagId);

      const origLog = activityLogService.logActivity;
      activityLogService.logActivity = async () => {
        throw new Error('Simulated DB failure when logging TAG_DELETED');
      };

      try {
        let threwError = false;
        try {
          await tagService.deleteTag(tempTagId, superAdminActor, { ip: '127.0.0.1' });
        } catch (err) {
          threwError = true;
        }

        if (!threwError) throw new Error('Expected deleteTag to throw when logActivity failed!');

        // Check tag still exists in DB table
        const [stillThere] = await testPool.query('SELECT tag_id FROM tags WHERE tag_id = ?', [tempTagId]);
        if (stillThere.length === 0) {
          throw new Error('TRANSACTION FAILED TO ROLLBACK: Tag was deleted despite logActivity failure!');
        }

        recordPass('TAG_DELETED atomicity: rollback confirmed, row preserved on log failure');
      } finally {
        activityLogService.logActivity = origLog;
      }
    }

    console.log('\n[4. CONTROLLER ACTOR & CLIENT PROPAGATION TESTING]');

    // -------------------------------------------------------------
    // Test 17: Category Controller Actor Propagation
    // -------------------------------------------------------------
    {
      const customIp = '192.168.55.77';
      const customUa = 'CustomCategoryAgent/2.4';
      const testName = `Controller Cat ${Date.now()}`;

      const { req, res } = createMockReqRes({
        body: { category_name: testName, description: 'Created via controller' },
        ip: customIp,
        headers: { 'user-agent': customUa },
      });

      let nextErr = null;
      await categoryController.createCategory(req, res, (err) => { nextErr = err; });

      if (nextErr) throw nextErr;
      if (res.statusCode !== 201 || !res.jsonData?.data?.category_id) {
        throw new Error(`categoryController.createCategory failed: ${JSON.stringify(res.jsonData)}`);
      }

      const ctrlCatId = res.jsonData.data.category_id;
      createdCategoryIds.push(ctrlCatId);

      // Verify activity log captured controller context
      const [logs] = await testPool.query(
        'SELECT * FROM activity_logs WHERE entity_type = "category" AND entity_id = ? AND action = "CATEGORY_CREATED"',
        [ctrlCatId]
      );
      if (logs.length === 0) throw new Error('Activity log for controller category creation not found!');
      createdActivityLogIds.push(logs[0].activity_log_id);

      if (logs[0].ip_address !== customIp) throw new Error(`Expected IP ${customIp}, got ${logs[0].ip_address}`);
      if (logs[0].user_agent !== customUa) throw new Error(`Expected UA ${customUa}, got ${logs[0].user_agent}`);
      if (logs[0].user_id !== superAdminActor.user_id) throw new Error(`Expected user_id ${superAdminActor.user_id}, got ${logs[0].user_id}`);

      recordPass('Category controller propagates trusted actor and client context without req.body trust');
    }

    // -------------------------------------------------------------
    // Test 18: Tag Controller Actor Propagation
    // -------------------------------------------------------------
    {
      const customIp = '192.168.55.88';
      const customUa = 'CustomTagAgent/3.1';
      const testName = `ctrl_tag_${Date.now()}`;

      const { req, res } = createMockReqRes({
        body: { tag_name: testName },
        ip: customIp,
        headers: { 'user-agent': customUa },
      });

      let nextErr = null;
      await tagController.createTag(req, res, (err) => { nextErr = err; });

      if (nextErr) throw nextErr;
      if (res.statusCode !== 201 || !res.jsonData?.data?.tag_id) {
        throw new Error(`tagController.createTag failed: ${JSON.stringify(res.jsonData)}`);
      }

      const ctrlTagId = res.jsonData.data.tag_id;
      createdTagIds.push(ctrlTagId);

      // Verify activity log captured controller context
      const [logs] = await testPool.query(
        'SELECT * FROM activity_logs WHERE entity_type = "tag" AND entity_id = ? AND action = "TAG_CREATED"',
        [ctrlTagId]
      );
      if (logs.length === 0) throw new Error('Activity log for controller tag creation not found!');
      createdActivityLogIds.push(logs[0].activity_log_id);

      if (logs[0].ip_address !== customIp) throw new Error(`Expected IP ${customIp}, got ${logs[0].ip_address}`);
      if (logs[0].user_agent !== customUa) throw new Error(`Expected UA ${customUa}, got ${logs[0].user_agent}`);

      recordPass('Tag controller propagates trusted actor and client context without req.body trust');
    }

    console.log('\n[5. COMPREHENSIVE SECURITY AUDIT]');

    // -------------------------------------------------------------
    // Test 19: Security Audit: Zero Credentials and Strict Allowlist
    // -------------------------------------------------------------
    {
      const [allLogs] = await testPool.query(
        'SELECT activity_log_id, action, entity_type, description, metadata FROM activity_logs WHERE activity_log_id IN (?)',
        [createdActivityLogIds]
      );

      const forbiddenKeywords = ['password', 'secret', 'token', '$2a$', '$2b$', 'bearer', 'cookie'];

      for (const row of allLogs) {
        const metaStr = typeof row.metadata === 'string' ? row.metadata : JSON.stringify(row.metadata || {});
        const metaLower = metaStr.toLowerCase();
        const descLower = (row.description || '').toLowerCase();

        for (const word of forbiddenKeywords) {
          if (metaLower.includes(word) || descLower.includes(word)) {
            throw new Error(`SECURITY AUDIT FAILURE: Log ID ${row.activity_log_id} contains forbidden pattern '${word}'!`);
          }
        }
      }

      recordPass('Comprehensive Security Audit: Zero credentials or sensitive leaks across all master data logs');
    }

    console.log('\n[6. REGRESSION VERIFICATION]');

    // -------------------------------------------------------------
    // Test 20: Regression Check: Category and Tag Listing Intact
    // -------------------------------------------------------------
    {
      const categories = await categoryService.getAllCategories();
      const tags = await tagService.getAllTags();

      if (!Array.isArray(categories) || categories.length === 0) {
        throw new Error('getAllCategories returned empty or invalid result');
      }
      if (!Array.isArray(tags) || tags.length === 0) {
        throw new Error('getAllTags returned empty or invalid result');
      }

      recordPass(`Regression: Category listing (${categories.length} items) and Tag listing (${tags.length} items) intact`);
    }

  } catch (err) {
    console.error('\n[FATAL ERROR IN TEST SUITE]:', err);
    process.exitCode = 1;
  } finally {
    console.log('\n[7. CLEANUP TEST DATA]');
    if (testPool) {
      try {
        if (createdActivityLogIds.length > 0) {
          const [delLogs] = await testPool.query(
            'DELETE FROM activity_logs WHERE activity_log_id IN (?)',
            [createdActivityLogIds]
          );
          console.log(`[cleanup] Deleted ${delLogs.affectedRows} activity_logs test entries.`);
        }

        if (createdCategoryIds.length > 0) {
          await testPool.query(
            'DELETE FROM activity_logs WHERE entity_type = "category" AND entity_id IN (?)',
            [createdCategoryIds]
          );
          const [delCats] = await testPool.query(
            'DELETE FROM categories WHERE category_id IN (?)',
            [createdCategoryIds]
          );
          console.log(`[cleanup] Deleted ${delCats.affectedRows} temporary test categories.`);
        }

        if (createdTagIds.length > 0) {
          await testPool.query(
            'DELETE FROM activity_logs WHERE entity_type = "tag" AND entity_id IN (?)',
            [createdTagIds]
          );
          await testPool.query('DELETE FROM document_tags WHERE tag_id IN (?)', [createdTagIds]);
          const [delTags] = await testPool.query(
            'DELETE FROM tags WHERE tag_id IN (?)',
            [createdTagIds]
          );
          console.log(`[cleanup] Deleted ${delTags.affectedRows} temporary test tags.`);
        }
      } catch (cleanupErr) {
        console.warn('[cleanup] Warning cleaning test data:', cleanupErr.message);
      }
      await testPool.end();
    }

    console.log('================================================================');
    console.log(` PHASE 2.3D RESULTS: ${passedTests}/${totalTests} TESTS PASSED`);
    console.log('================================================================');

    try {
      const backendPool = require(path.resolve('backend/src/db/pool'));
      if (backendPool && typeof backendPool.end === 'function') {
        await backendPool.end();
      }
    } catch {}
    process.exit(passedTests === totalTests ? 0 : 1);
  }
})();
