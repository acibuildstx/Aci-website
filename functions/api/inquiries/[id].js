import { isInquiryId } from '../../../lib/inquiry-id.js';
import { HttpError, json, requireOwner } from '../../../lib/security.js';

export async function onRequestDelete({ request, env, params }) {
  await requireOwner(request, env);
  const { id } = params;
  if (!isInquiryId(id)) {
    throw new HttpError(400, 'Invalid service request.');
  }
  const { ACI_DB: db, ACI_PRIVATE_BUCKET: bucket } = env;
  if (!db) throw new HttpError(503, 'Service requests are unavailable.');
  if (!await db.prepare('SELECT id FROM inquiries WHERE id = ?').bind(id).first()) {
    throw new HttpError(404, 'Service request not found.');
  }

  // Keep the keys available for retry if storage or the database fails.
  const { results } = await db.prepare('SELECT r2_key FROM private_media_tokens WHERE inquiry_id = ?').bind(id).all();
  if (results.some(file => !file.r2_key.startsWith(`customer-submissions/${id}/`))) {
    throw new HttpError(409, 'Invalid attachment reference.');
  }
  if (results.length > 0) {
    if (!bucket) throw new HttpError(503, 'Attachment storage is unavailable.');
    await Promise.all(results.map(file => bucket.delete(file.r2_key)));
  }
  await db.batch([
    db.prepare('DELETE FROM private_media_tokens WHERE inquiry_id = ?').bind(id),
    db.prepare('DELETE FROM email_notifications WHERE inquiry_id = ?').bind(id),
    db.prepare('DELETE FROM inquiries WHERE id = ?').bind(id)
  ]);
  return json({ deleted: true });
}
