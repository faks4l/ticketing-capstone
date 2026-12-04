import { DomainError } from '../domain/errors.js';

export function createRateLimiter({ max = 10, windowMs = 60_000, now = () => Date.now() } = {}) {
  const hits = new Map();

  return function check(key) {
    const t = now();
    const recent = (hits.get(key) ?? []).filter((time) => t - time < windowMs);
    if (recent.length >= max) {
      hits.set(key, recent);
      throw new DomainError('RATE_LIMITED', 'Too many attempts. Please wait a minute and try again.');
    }
    recent.push(t);
    hits.set(key, recent);
  };
}
