import { deleteInquiry } from '../../../lib/inquiries.js';
import { HttpError, requireOwner } from '../../../lib/security.js';

export async function onRequestDelete({ request, env, params }) {
  await requireOwner(request, env);
  if (typeof params.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(params.id)) {
    throw new HttpError(400, 'Invalid service request.');
  }
  return deleteInquiry(env, params.id);
}
