import { json, readJson, HttpError } from '../../../lib/security.js';
import { galleryWithPhotoIds, validateGallery, parseGallery, GALLERY_DRAFT_ID, GALLERY_PUBLISHED_ID, GALLERY_REVISION } from '../../../lib/gallery.js';

const currentState = `
  SELECT id AS gallery_id, payload, updated_at FROM gallery_state
  WHERE id IN (?1, ?2) ORDER BY CASE id WHEN ?1 THEN 0 ELSE 1 END LIMIT 1
`;

function version(row) {
  return row ? `${row.gallery_id}/${row.updated_at}` : null;
}

export async function onRequestGet({ env }) {
  if (!env.ACI_DB) throw new HttpError(503, 'Gallery database is not configured.');
  const row = await env.ACI_DB.prepare(currentState).bind(GALLERY_DRAFT_ID, GALLERY_PUBLISHED_ID).first();
  return json(row
    ? { ...galleryWithPhotoIds(parseGallery(row.payload)), initialized: true, version: version(row) }
    : { categories: [], heroImage: null, initialized: false, version: null });
}

export async function onRequestPost({ request, env }) {
  if (!env.ACI_DB) throw new HttpError(503, 'Gallery database is not configured.');
  const data = await readJson(request);
  if (data.revision !== GALLERY_REVISION) throw new HttpError(409, 'Reload the Owner Portal to load the current gallery before saving.');
  if (!['draft', 'publish'].includes(data.mode)) throw new HttpError(400, 'Invalid save mode.');
  const row = await env.ACI_DB.prepare(currentState).bind(GALLERY_DRAFT_ID, GALLERY_PUBLISHED_ID).first();
  if (data.version !== version(row)) throw new HttpError(409, 'The portal loaded an older gallery version. Reload the Owner Portal before saving.');
  const payload = JSON.stringify(galleryWithPhotoIds(validateGallery(data)));
  const now = new Date(Math.max(Date.now(), (Date.parse(row?.updated_at) || 0) + 1)).toISOString();
  // One conditional statement compares the loaded snapshot and writes draft and published rows atomically.
  const result = await env.ACI_DB.prepare(`
    WITH current AS MATERIALIZED (
      SELECT id, updated_at FROM gallery_state
      WHERE id IN (?, ?) ORDER BY id = ? DESC LIMIT 1
    )
    INSERT INTO gallery_state (id, payload, updated_at)
    SELECT targets.id, ?, ?
    FROM (SELECT ? AS id UNION ALL SELECT ? WHERE ? = 'publish') AS targets
    LEFT JOIN current ON TRUE
    WHERE current.id IS ? AND current.updated_at IS ?
    ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
    RETURNING id AS gallery_id, updated_at
  `).bind(GALLERY_DRAFT_ID, GALLERY_PUBLISHED_ID, GALLERY_DRAFT_ID, payload, now,
    GALLERY_DRAFT_ID, GALLERY_PUBLISHED_ID, data.mode, row?.gallery_id ?? null, row?.updated_at ?? null).all();
  const draft = result.results.find(saved => saved.gallery_id === GALLERY_DRAFT_ID);
  if (!draft) throw new HttpError(409, 'The database could not save the gallery because its version changed during the save.');
  return json({ ok: true, mode: data.mode, version: version(draft) });
}
