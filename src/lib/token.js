import { createHmac, timingSafeEqual } from 'node:crypto';

function b64(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}

function sign(data, secret) {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function signToken(claims, secret, { ttlSeconds = 3600, now = () => Date.now() } = {}) {
  if (!secret) throw new Error('A token secret is required');
  const iat = Math.floor(now() / 1000);
  const header = b64({ alg: 'HS256', typ: 'JWT' });
  const payload = b64({ ...claims, iat, exp: iat + ttlSeconds });
  return `${header}.${payload}.${sign(`${header}.${payload}`, secret)}`;
}

// Returns the claims, or null for anything wrong with the token.
export function verifyToken(token, secret, { now = () => Date.now() } = {}) {
  if (typeof token !== 'string' || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;

  try {
    if (JSON.parse(Buffer.from(header, 'base64url').toString()).alg !== 'HS256') return null;

    const expected = Buffer.from(sign(`${header}.${payload}`, secret));
    const actual = Buffer.from(signature);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (typeof claims.exp !== 'number' || claims.exp <= Math.floor(now() / 1000)) return null;
    return claims;
  } catch {
    return null;
  }
}
