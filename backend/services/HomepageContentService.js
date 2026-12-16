/**
 * HomepageContentService
 * Enterprise visual CMS state engine managing Draft vs Published homepage layouts,
 * section duplication, drag-and-drop ordering, and visual media properties.
 */

const { pool } = require('../config/db');
const { invalidate } = require('./cacheService');

function normalizeSectionItem(sec, idx) {
  const cfg = typeof sec.config === 'string'
    ? (() => { try { return JSON.parse(sec.config); } catch { return {}; } })()
    : (sec.config || {});
  return {
    id: sec.id || `draft_${Date.now()}_${idx}`,
    type: String(sec.type || 'featured_products').trim(),
    title: sec.title ?? '',
    subtitle: sec.subtitle ?? '',
    config: cfg,
    sort_order: idx + 1,
    is_active: sec.is_active !== false,
  };
}

async function getPublishedSections() {
  const res = await pool.query(`SELECT * FROM src_homepage_sections ORDER BY sort_order ASC, id ASC`);
  return res.rows;
}

async function ensureDraftState(businessId = 1) {
  try {
    const existing = await pool.query(
      `SELECT * FROM src_homepage_draft_state WHERE business_id = $1 LIMIT 1`,
      [businessId || 1]
    );
    if (existing.rows.length && Array.isArray(existing.rows[0].sections_draft) && existing.rows[0].sections_draft.length) {
      return existing.rows[0];
    }
    const live = await getPublishedSections();
    const normalized = live.map(normalizeSectionItem);
    const upserted = await pool.query(
      `INSERT INTO src_homepage_draft_state (business_id, sections_draft, has_unpublished_changes, updated_at)
       VALUES ($1, $2::jsonb, FALSE, NOW())
       ON CONFLICT (business_id) DO UPDATE SET sections_draft = $2::jsonb
       RETURNING *`,
      [businessId || 1, JSON.stringify(normalized)]
    );
    return upserted.rows[0];
  } catch (err) {
    if (err.message && (err.message.includes('does not exist') || err.message.includes('relation'))) {
      console.warn('[HomepageContentService] src_homepage_draft_state table missing — triggering migration...');
      try {
        const { broadcastMigrations } = require('../migrations/broadcastMigrations');
        broadcastMigrations().catch(() => {});
      } catch {}
      // Return a safe in-memory default
      const live = await getPublishedSections().catch(() => []);
      return {
        business_id: businessId || 1,
        sections_draft: live.map(normalizeSectionItem),
        has_unpublished_changes: false,
        updated_at: new Date(),
        published_at: null,
      };
    }
    throw err;
  }
}

async function getBuilderState(businessId = 1) {
  const [draftState, published, banners] = await Promise.all([
    ensureDraftState(businessId),
    getPublishedSections(),
    pool.query(`SELECT * FROM src_banners ORDER BY sort_order ASC, id ASC`).then(r => r.rows),
  ]);
  return {
    draft_sections: draftState.sections_draft || [],
    published_sections: published,
    banners,
    has_unpublished_changes: !!draftState.has_unpublished_changes,
    updated_at: draftState.updated_at,
    published_at: draftState.published_at,
  };
}

async function saveDraftSections(businessId = 1, sections = [], userId = null) {
  if (!Array.isArray(sections)) {
    throw Object.assign(new Error('sections must be an array'), { status: 400 });
  }
  const normalized = sections.map(normalizeSectionItem);
  const res = await pool.query(
    `INSERT INTO src_homepage_draft_state (business_id, sections_draft, has_unpublished_changes, updated_by, updated_at)
     VALUES ($1, $2::jsonb, TRUE, $3, NOW())
     ON CONFLICT (business_id)
     DO UPDATE SET sections_draft = $2::jsonb, has_unpublished_changes = TRUE, updated_by = $3, updated_at = NOW()
     RETURNING *`,
    [businessId || 1, JSON.stringify(normalized), userId || null]
  );
  return res.rows[0];
}

async function publishDraft(businessId = 1, userId = null) {
  const draftState = await ensureDraftState(businessId);
  const draftList = (draftState.sections_draft || []).map(normalizeSectionItem);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM src_homepage_sections');
    const published = [];
    for (let i = 0; i < draftList.length; i++) {
      const s = draftList[i];
      const ins = await client.query(
        `INSERT INTO src_homepage_sections (type, title, subtitle, config, sort_order, is_active, status, updated_at)
         VALUES ($1,$2,$3,$4::jsonb,$5,$6,'published',NOW())
         RETURNING *`,
        [s.type, s.title || null, s.subtitle || null, JSON.stringify(s.config || {}), i + 1, s.is_active !== false]
      );
      published.push(ins.rows[0]);
    }

    const syncedDraft = published.map(normalizeSectionItem);
    await client.query(
      `UPDATE src_homepage_draft_state
       SET sections_draft = $1::jsonb, has_unpublished_changes = FALSE, updated_by = $2, published_at = NOW(), updated_at = NOW()
       WHERE business_id = $3`,
      [JSON.stringify(syncedDraft), userId || null, businessId || 1]
    );
    await client.query('COMMIT');
    await invalidate('homepage:*').catch(() => {});
    return { published_sections: published, has_unpublished_changes: false };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function discardDraft(businessId = 1) {
  const live = await getPublishedSections();
  const normalized = live.map(normalizeSectionItem);
  const res = await pool.query(
    `INSERT INTO src_homepage_draft_state (business_id, sections_draft, has_unpublished_changes, updated_at)
     VALUES ($1, $2::jsonb, FALSE, NOW())
     ON CONFLICT (business_id)
     DO UPDATE SET sections_draft = $2::jsonb, has_unpublished_changes = FALSE, updated_at = NOW()
     RETURNING *`,
    [businessId || 1, JSON.stringify(normalized)]
  );
  return res.rows[0];
}

async function duplicatePublishedSection(id, businessId = 1) {
  const srcRes = await pool.query('SELECT * FROM src_homepage_sections WHERE id = $1 LIMIT 1', [id]);
  if (!srcRes.rows.length) throw Object.assign(new Error('Section not found'), { status: 404 });
  const src = srcRes.rows[0];
  const copyTitle = src.title ? `${src.title} (Copy)` : `${src.type} Copy`;
  const ins = await pool.query(
    `INSERT INTO src_homepage_sections (type, title, subtitle, config, sort_order, is_active, status, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,'published',NOW())
     RETURNING *`,
    [src.type, copyTitle, src.subtitle, typeof src.config === 'string' ? src.config : JSON.stringify(src.config || {}), (src.sort_order || 0) + 1, src.is_active]
  );
  await discardDraft(businessId).catch(() => {});
  return ins.rows[0];
}

module.exports = {
  getPublishedSections,
  getBuilderState,
  saveDraftSections,
  publishDraft,
  discardDraft,
  duplicatePublishedSection,
};
