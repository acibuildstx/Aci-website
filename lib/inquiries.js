import { HttpError, json } from './security.js';

// Use the stored ID verbatim as a parameterized database key.
export function isInquiryId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 && !value.includes('\0');
}

export async function deleteInquiry(env, id) {
  if (!isInquiryId(id)) throw new HttpError(400, 'Invalid service request.');
  const { ACI_DB: db, ACI_PRIVATE_BUCKET: bucket } = env;
  if (!db) throw new HttpError(503, 'Service requests are unavailable.');
  if (!await db.prepare('SELECT id FROM inquiries WHERE id = ?').bind(id).first()) {
    throw new HttpError(404, 'Service request not found.');
  }

  // Keep the keys available for retry if storage or the database fails.
  const { results } = await db.prepare('SELECT r2_key FROM private_media_tokens WHERE inquiry_id = ?').bind(id).all();
  const prefix = `customer-submissions/${id}/`;
  if (results.some(({ r2_key: key }) => {
    if (!key.startsWith(prefix)) return true;
    const name = key.slice(prefix.length);
    return !name || name.includes('/');
  })) {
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
