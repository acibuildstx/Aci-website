import { deleteInquiry, isInquiryId } from '../../../lib/inquiries.js';
import { HttpError, json } from '../../../lib/security.js';

export async function onRequestGet({ request, env }) {
  if (!env.ACI_DB) throw new HttpError(503, 'Service requests are unavailable.');
  const after = new URL(request.url).searchParams.get('after');
  if (after !== null && !isInquiryId(after)) {
    throw new HttpError(400, 'Invalid service request cursor.');
  }

  const limit = 25;
  const query = 'SELECT id AS id, name, service, location, created_at FROM inquiries';
  const statement = after
    ? env.ACI_DB.prepare(`${query} WHERE (created_at, id) <= (SELECT created_at, id FROM inquiries WHERE id = ?) ORDER BY created_at DESC, id DESC LIMIT ?`).bind(after, limit + 1)
    : env.ACI_DB.prepare(`${query} ORDER BY created_at DESC, id DESC LIMIT ?`).bind(limit + 1);
  const { results } = await statement.all();
  const inquiries = results.slice(0, limit);
  return json({ inquiries, next: results.length > limit ? results[limit].id : null });
}

export function onRequestDelete({ request, env }) {
  const { searchParams } = new URL(request.url);
  const ids = searchParams.getAll('id');
  if (ids.length !== 1) throw new HttpError(400, 'Invalid service request.');
  return deleteInquiry(env, ids[0]);
}
