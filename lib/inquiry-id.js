// Inquiry IDs are opaque database keys. Keep them safe to use in a single URL segment and R2 prefix.
export function isInquiryId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}
