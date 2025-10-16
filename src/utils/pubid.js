import crypto from 'crypto';

// base36 (0-9a-z), compact, URL safe
function randBase36(len) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (const b of bytes) out += (b % 36).toString(36);
  return out;
}

/**
 * Generate a public id like "k9h3t2-a4z7qm-x1t7c0"
 * 3 chunks of 6 base36 chars separated by dashes.
 */
export function generatePublicId() {
  return [randBase36(6), randBase36(6), randBase36(6)].join('-');
}

/** Validate wid from URL: letters/numbers/dashes, 3 chunks of 6 (tolerant to future changes). */
export function isValidPublicId(s) {
  return typeof s === 'string' && /^[a-z0-9-]{5,64}$/i.test(s);
}
