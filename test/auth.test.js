import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/http/app.js';
import { buildRouter } from '../src/http/routes.js';
import { createGuards } from '../src/http/guards.js';
import { MemoryRepository } from '../src/repositories/memory.js';
import { MockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createEventService } from '../src/services/eventService.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createAuthService } from '../src/services/authService.js';
import { signToken } from '../src/lib/token.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const SECRET = 'test-secret';
let server;
let base;

before(async () => {
  const repo = new MemoryRepository();
  const auth = createAuthService(repo, { secret: SECRET });
  const events = createEventService(repo);
  const bookings = createBookingService(repo, new MockPaymentGateway());
  server = createApp({ router: buildRouter({ events, bookings, auth, guards: createGuards(auth) }), publicDir });
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

async function call(method, url, token, body) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}

async function signup(email, role) {
  const res = await call('POST', '/api/auth/signup', null, { email, password: 'password123', role });
  return res.body.token;
}

test('S01: signup makes an attendee, returns a token and never a password', async () => {
  const res = await call('POST', '/api/auth/signup', null, { email: 'new@test.com', password: 'password123' });
  assert.equal(res.status, 201);
  assert.equal(res.body.user.role, 'attendee');
  assert.ok(res.body.token);
  assert.ok(!JSON.stringify(res.body).includes('password'));
});

test('S01: a repeated email gives 409 EMAIL_TAKEN', async () => {
  await signup('twice@test.com');
  const res = await call('POST', '/api/auth/signup', null, { email: 'TWICE@test.com', password: 'password123' });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'EMAIL_TAKEN');
});

test('S01: a short password or a bad email gives 400 VALIDATION', async () => {
  const a = await call('POST', '/api/auth/signup', null, { email: 'x@test.com', password: 'short' });
  const b = await call('POST', '/api/auth/signup', null, { email: 'nope', password: 'password123' });
  assert.equal(a.status, 400);
  assert.equal(b.status, 400);
});

test('S01: login returns a token that /me accepts', async () => {
  await signup('login@test.com');
  const res = await call('POST', '/api/auth/login', null, { email: 'login@test.com', password: 'password123' });
  assert.equal(res.status, 200);
  const me = await call('GET', '/api/auth/me', res.body.token);
  assert.equal(me.body.user.email, 'login@test.com');
});

test('S01: a wrong password and an unknown email give the same error and message', async () => {
  await signup('same@test.com');
  const wrong = await call('POST', '/api/auth/login', null, { email: 'same@test.com', password: 'bad-password' });
  const unknown = await call('POST', '/api/auth/login', null, { email: 'ghost@test.com', password: 'bad-password' });
  assert.equal(wrong.status, 401);
  assert.deepEqual(wrong.body, unknown.body);
  assert.equal(wrong.body.error.code, 'INVALID_CREDENTIALS');
});

test('S01: a missing, edited or expired token gives 401 UNAUTHENTICATED', async () => {
  const token = await signup('tok@test.com');
  const [h, , s] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'x', role: 'organizer', exp: 9999999999 })).toString('base64url');
  const expired = signToken({ sub: 'x', role: 'attendee' }, SECRET, { ttlSeconds: 10, now: () => 0 });
  for (const t of [null, 'garbage', `${h}.${forged}.${s}`, expired]) {
    const res = await call('GET', '/api/auth/me', t);
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, 'UNAUTHENTICATED');
  }
});

test('roles are checked on the server: an attendee cannot create an event, an organizer cannot book', async () => {
  const attendee = await signup('att@test.com', 'attendee');
  const organizer = await signup('org@test.com', 'organizer');
  const ev = { title: 'X', city: 'Lagos', startsAt: '2026-12-05T17:00:00Z' };
  assert.equal((await call('POST', '/api/events', attendee, ev)).status, 403);
  assert.equal((await call('POST', '/api/events', organizer, ev)).status, 201);
  assert.equal((await call('POST', '/api/bookings', organizer, { tierId: 'x', quantity: 1 })).status, 403);
});

test('S13: one organizer cannot edit another organizer\'s event', async () => {
  const a = await signup('orga@test.com', 'organizer');
  const b = await signup('orgb@test.com', 'organizer');
  const ev = await call('POST', '/api/events', a, { title: 'Mine', city: 'Lagos', startsAt: '2026-12-05T17:00:00Z' });
  const res = await call('POST', `/api/events/${ev.body.id}/tiers`, b, { name: 'G', priceCents: 100, capacity: 5 });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'FORBIDDEN');
});

test('S13: one attendee cannot read another attendee\'s booking, and the list holds only their own', async () => {
  const org = await signup('orgc@test.com', 'organizer');
  const ada = await signup('ada2@test.com');
  const bayo = await signup('bayo2@test.com');
  const ev = await call('POST', '/api/events', org, { title: 'Show', city: 'Lagos', startsAt: '2026-12-05T17:00:00Z' });
  const tier = await call('POST', `/api/events/${ev.body.id}/tiers`, org, { name: 'G', priceCents: 100, capacity: 5 });
  await call('POST', `/api/events/${ev.body.id}/publish`, org);
  const booking = await call('POST', '/api/bookings', ada, { tierId: tier.body.id, quantity: 1 });

  const peek = await call('GET', `/api/bookings/${booking.body.reference}`, bayo);
  assert.equal(peek.status, 403);
  assert.equal((await call('GET', '/api/bookings', bayo)).body.bookings.length, 0);
  assert.equal((await call('GET', '/api/bookings', ada)).body.bookings.length, 1);
});
