import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/http/app.js';
import { buildRouter } from '../src/http/routes.js';
import { createGuards } from '../src/http/guards.js';
import { createRateLimiter } from '../src/lib/rateLimit.js';
import { MemoryRepository } from '../src/repositories/memory.js';
import { MockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createEventService } from '../src/services/eventService.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createAuthService } from '../src/services/authService.js';
import { createCheckinService } from '../src/services/checkinService.js';

let server;
let base;
before(async () => {
  const repo = new MemoryRepository();
  const auth = createAuthService(repo, { secret: 'login-secret' });
  server = createApp({
    router: buildRouter({
      events: createEventService(repo), bookings: createBookingService(repo, new MockPaymentGateway()),
      auth, guards: createGuards(auth), checkin: createCheckinService(repo, { ticketSecret: 'ticket-secret' }),
      limit: createRateLimiter({ max: 3, windowMs: 60_000 }),
    }),
    publicDir: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public'),
  });
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

test('every response carries the security headers, with no inline scripts allowed', async () => {
  for (const url of ['/health', '/', '/api/nothing']) {
    const res = await fetch(base + url);
    const csp = res.headers.get('content-security-policy');
    assert.ok(csp.includes("script-src 'self'"));
    assert.ok(!csp.includes('unsafe-inline'));
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(res.headers.get('referrer-policy'));
  }
});

test('too many login attempts from one address give 429 RATE_LIMITED', async () => {
  const statuses = [];
  for (let i = 0; i < 5; i++) {
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'x@test.com', password: 'wrong-password' }),
    });
    statuses.push(res.status);
  }
  assert.deepEqual(statuses.slice(0, 3), [401, 401, 401]);
  assert.deepEqual(statuses.slice(3), [429, 429]);
});

test('the rate limiter forgets old attempts once the window has passed', () => {
  let t = 0;
  const check = createRateLimiter({ max: 2, windowMs: 1000, now: () => t });
  check('a'); check('a');
  assert.throws(() => check('a'), (e) => e.code === 'RATE_LIMITED');
  t = 1500;
  check('a');
});
