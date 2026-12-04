import { createHmac, timingSafeEqual } from 'node:crypto';

function sign(data, secret) {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function signTicket(reference, secret, { now = () => Date.now() } = {}) {
  if (!secret) throw new Error('A ticket secret is required');
  const payload = Buffer.from(JSON.stringify({ r: reference, iat: Math.floor(now() / 1000) })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

// Returns the booking reference, or null if the code was edited or made up.
export function verifyTicket(code, secret) {
  if (typeof code !== 'string' || !secret) return null;
  const parts = code.trim().split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  const expected = Buffer.from(sign(payload, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const { r } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return typeof r === 'string' ? r : null;
  } catch {
    return null;
  }
}
