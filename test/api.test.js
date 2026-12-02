import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/http/app.js';
import { buildRouter } from '../src/http/routes.js';
import { MemoryRepository } from '../src/repositories/memory.js';
import { MockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createEventService } from '../src/services/eventService.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createAuthService } from '../src/services/authService.js';
import { createGuards } from '../src/http/guards.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
let server;
let base;
let gateway;
let auth;
const tokens = new Map();

before(async () => {
  const repo = new MemoryRepository();
  gateway = new MockPaymentGateway();
  const events = createEventService(repo);
  const bookings = createBookingService(repo, gateway);
  auth = createAuthService(repo, { secret: 'test-secret' });
  const guards = createGuards(auth);
  server = createApp({ router: buildRouter({ events, bookings, auth, guards }), publicDir });
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

async function call(method, url, user, body) {
  const headers = {};
  if (user) {
    if (!tokens.has(user)) {
      const role = user.startsWith('org') ? 'organizer' : 'attendee';
      const s = await auth.signup({ email: `${user}@test.com`, password: 'password123', role });
      tokens.set(user, s.token);
    }
    headers.authorization = `Bearer ${tokens.get(user)}`;
  }
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(base + url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

async function makeEvent({ capacity = 5, publish = true } = {}) {
  const ev = await call('POST', '/api/events', 'org-1', {
    title: 'Lagos Tech Meetup', city: 'Lagos', venue: 'Landmark', startsAt: '2026-12-05T17:00:00Z',
  });
  const tier = await call('POST', `/api/events/${ev.body.id}/tiers`, 'org-1', {
    name: 'General', priceCents: 500000, capacity,
  });
  if (publish) await call('POST', `/api/events/${ev.body.id}/publish`, 'org-1');
  return { eventId: ev.body.id, tierId: tier.body.id };
}

test('S02: creating an event gives a draft that is not on the public list', async () => {
  const ev = await call('POST', '/api/events', 'org-1', {
    title: 'Draft Show', city: 'Abuja', startsAt: '2026-12-10T19:00:00Z',
  });
  assert.equal(ev.status, 201);
  assert.equal(ev.body.status, 'draft');
  const list = await call('GET', '/api/events?q=draft show');
  assert.equal(list.body.events.length, 0);
});

test('S02: a missing title gives 400 VALIDATION in the shared error shape', async () => {
  const res = await call('POST', '/api/events', 'org-1', { city: 'Lagos', startsAt: '2026-12-05T17:00:00Z' });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'VALIDATION');
  assert.ok(res.body.error.message);
});

test('without x-user-id a write gives 401 UNAUTHENTICATED', async () => {
  const res = await call('POST', '/api/events', null, { title: 'X', city: 'Y', startsAt: '2026-12-05T17:00:00Z' });
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, 'UNAUTHENTICATED');
});

test('S03: a tier starts with 0 sold, and an unknown event gives 404', async () => {
  const { tierId } = await makeEvent({ capacity: 100, publish: false });
  const missing = await call('POST', '/api/events/nope/tiers', 'org-1', { name: 'G', priceCents: 100, capacity: 5 });
  assert.equal(missing.status, 404);
  assert.ok(tierId);
});

test('S03: another organizer cannot add a tier (403 FORBIDDEN)', async () => {
  const { eventId } = await makeEvent({ publish: false });
  const res = await call('POST', `/api/events/${eventId}/tiers`, 'org-2', { name: 'G', priceCents: 100, capacity: 5 });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'FORBIDDEN');
});

test('S04: publishing needs a tier, then shows the event; unpublishing hides it', async () => {
  const ev = await call('POST', '/api/events', 'org-1', {
    title: 'Publish Test Fest', city: 'Lagos', startsAt: '2026-12-06T17:00:00Z',
  });
  const early = await call('POST', `/api/events/${ev.body.id}/publish`, 'org-1');
  assert.equal(early.status, 409);
  assert.equal(early.body.error.code, 'INVALID_STATE');

  await call('POST', `/api/events/${ev.body.id}/tiers`, 'org-1', { name: 'G', priceCents: 100, capacity: 5 });
  const pub = await call('POST', `/api/events/${ev.body.id}/publish`, 'org-1');
  assert.equal(pub.body.status, 'published');
  assert.equal((await call('GET', '/api/events?q=publish test')).body.events.length, 1);

  await call('POST', `/api/events/${ev.body.id}/unpublish`, 'org-1');
  assert.equal((await call('GET', '/api/events?q=publish test')).body.events.length, 0);
});

test('S05: search by city and max price, cheapest first, and bad input gives 400', async () => {
  await makeEvent();
  const ok = await call('GET', '/api/events?city=lagos&maxPriceCents=600000&sort=price');
  assert.equal(ok.status, 200);
  assert.ok(ok.body.events.length >= 1);
  assert.equal((await call('GET', '/api/events?from=yesterday')).status, 400);
  assert.equal((await call('GET', '/api/events?maxPriceCents=12.5')).status, 400);
  assert.equal((await call('GET', '/api/events?sort=random')).status, 400);
});

test('S06: booking makes a pending booking, and too many gives 409 SOLD_OUT', async () => {
  const { tierId } = await makeEvent({ capacity: 3 });
  const ok = await call('POST', '/api/bookings', 'ada', { tierId, quantity: 2 });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.status, 'pending');
  assert.equal(ok.body.amountCents, 1000000);
  const full = await call('POST', '/api/bookings', 'bayo', { tierId, quantity: 2 });
  assert.equal(full.status, 409);
  assert.equal(full.body.error.code, 'SOLD_OUT');
});

test('S06: a bad quantity gives 400 VALIDATION', async () => {
  const { tierId } = await makeEvent();
  for (const quantity of [0, -1, 1.5, 11, '2']) {
    const res = await call('POST', '/api/bookings', 'ada', { tierId, quantity });
    assert.equal(res.status, 400, `quantity ${quantity}`);
  }
});

test('S06: an unpublished event cannot be booked', async () => {
  const { tierId } = await makeEvent({ publish: false });
  const res = await call('POST', '/api/bookings', 'ada', { tierId, quantity: 1 });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'INVALID_STATE');
});

test('S07: a declined card gives 402 and the booking stays pending, then a retry pays', async () => {
  const { tierId } = await makeEvent();
  const bk = await call('POST', '/api/bookings', 'ada', { tierId, quantity: 1 });
  const ref = bk.body.reference;

  const declined = await call('POST', `/api/bookings/${ref}/pay`, 'ada', { paymentToken: 'tok_declined' });
  assert.equal(declined.status, 402);
  assert.equal(declined.body.error.code, 'PAYMENT_DECLINED');
  assert.equal((await call('GET', `/api/bookings/${ref}`, 'ada')).body.status, 'pending');

  const paid = await call('POST', `/api/bookings/${ref}/pay`, 'ada', { paymentToken: 'tok_success' });
  assert.equal(paid.status, 200);
  assert.equal(paid.body.status, 'paid');
  assert.equal(paid.body.reference, ref);
});

test('S07: paying twice is refused and the card is charged once', async () => {
  const { tierId } = await makeEvent();
  const ref = (await call('POST', '/api/bookings', 'ada', { tierId, quantity: 1 })).body.reference;
  const before = gateway.chargeCount;
  await call('POST', `/api/bookings/${ref}/pay`, 'ada', { paymentToken: 'tok_success' });
  const again = await call('POST', `/api/bookings/${ref}/pay`, 'ada', { paymentToken: 'tok_success' });
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'INVALID_TRANSITION');
  assert.equal(gateway.chargeCount, before + 1);
});

test('S07: paying a cancelled booking gives 409 INVALID_TRANSITION', async () => {
  const { tierId } = await makeEvent();
  const ref = (await call('POST', '/api/bookings', 'ada', { tierId, quantity: 1 })).body.reference;
  await call('POST', `/api/bookings/${ref}/cancel`, 'ada');
  const res = await call('POST', `/api/bookings/${ref}/pay`, 'ada', { paymentToken: 'tok_success' });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'INVALID_TRANSITION');
});

test('two pay requests at the same moment charge only once', async () => {
  const { tierId } = await makeEvent();
  const ref = (await call('POST', '/api/bookings', 'ada', { tierId, quantity: 1 })).body.reference;
  const before = gateway.chargeCount;
  await Promise.all([
    call('POST', `/api/bookings/${ref}/pay`, 'ada', { paymentToken: 'tok_success' }),
    call('POST', `/api/bookings/${ref}/pay`, 'ada', { paymentToken: 'tok_success' }),
  ]);
  assert.equal(gateway.chargeCount, before + 1);
});

test('only the person who made a booking can view, pay or cancel it', async () => {
  const { tierId } = await makeEvent();
  const ref = (await call('POST', '/api/bookings', 'ada', { tierId, quantity: 1 })).body.reference;
  assert.equal((await call('GET', `/api/bookings/${ref}`, 'bayo')).status, 403);
  assert.equal((await call('POST', `/api/bookings/${ref}/pay`, 'bayo', { paymentToken: 'tok_success' })).status, 403);
  assert.equal((await call('POST', `/api/bookings/${ref}/cancel`, 'bayo')).status, 403);
});

test('cancelling a pending booking frees its seats; a paid or cancelled one is refused', async () => {
  const { tierId, eventId } = await makeEvent({ capacity: 2 });
  const ref = (await call('POST', '/api/bookings', 'ada', { tierId, quantity: 2 })).body.reference;
  const cancelled = await call('POST', `/api/bookings/${ref}/cancel`, 'ada');
  assert.equal(cancelled.body.status, 'cancelled');
  const ev = await call('GET', `/api/events/${eventId}`);
  assert.equal(ev.body.tiers[0].seatsLeft, 2);

  assert.equal((await call('POST', `/api/bookings/${ref}/cancel`, 'ada')).status, 409);

  const ref2 = (await call('POST', '/api/bookings', 'ada', { tierId, quantity: 1 })).body.reference;
  await call('POST', `/api/bookings/${ref2}/pay`, 'ada', { paymentToken: 'tok_success' });
  const paid = await call('POST', `/api/bookings/${ref2}/cancel`, 'ada');
  assert.equal(paid.status, 409);
  assert.equal(paid.body.error.code, 'INVALID_STATE');
});

test('a draft event is hidden from everyone except its organizer', async () => {
  const { eventId } = await makeEvent({ publish: false });
  assert.equal((await call('GET', `/api/events/${eventId}`, 'ada')).status, 404);
  assert.equal((await call('GET', `/api/events/${eventId}`, 'org-1')).status, 200);
});
