import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFakeClock } from '../src/lib/clock.js';
import { openDatabase } from '../src/db/connection.js';
import { MemoryRepository } from '../src/repositories/memory.js';
import { SqliteRepository } from '../src/repositories/sqlite.js';
import { MockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { signTicket } from '../src/lib/ticketToken.js';
import { createEventService } from '../src/services/eventService.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createAuthService } from '../src/services/authService.js';
import { createCheckinService } from '../src/services/checkinService.js';
import { createGuards } from '../src/http/guards.js';
import { createApp } from '../src/http/app.js';
import { buildRouter } from '../src/http/routes.js';

const SECRET = 'ticket-secret';
const START = '2026-12-20T12:00:00Z';
const codeOf = async (p) => { try { await p; } catch (e) { return e.code; } return null; };

async function setup(repo, { pay = true } = {}) {
  const clock = createFakeClock(Date.parse('2026-12-01T10:00:00Z'));
  const events = createEventService(repo);
  const bookings = createBookingService(repo, new MockPaymentGateway(), { clock });
  const checkin = createCheckinService(repo, { ticketSecret: SECRET, clock });
  const ev = await events.createEvent('org-1', { title: 'Show', city: 'Lagos', startsAt: START });
  const tier = await events.addTier('org-1', ev.id, { name: 'G', priceCents: 1000, capacity: 5 });
  await events.publish('org-1', ev.id);
  const b = await bookings.book('ada', { tierId: tier.id, quantity: 2 });
  if (pay) await bookings.pay('ada', b.reference, { paymentToken: 'tok_success' });
  return { repo, bookings, checkin, ev, b };
}

const repos = {
  memory: () => new MemoryRepository(),
  sqlite: () => new SqliteRepository(openDatabase(':memory:')),
};

for (const [name, make] of Object.entries(repos)) {
  test(`S14 (${name}): scanning a paid booking's code checks it in and records the time`, async () => {
    const { checkin, b, ev } = await setup(make());
    const { code } = await checkin.ticketFor('ada', b.reference);
    const res = await checkin.checkIn({ code, eventId: ev.id });
    assert.equal(res.reference, b.reference);
    assert.ok(res.checkedInAt);
    assert.equal(await codeOf(checkin.ticketFor('bayo', b.reference)), 'FORBIDDEN');
  });

  test(`S15 (${name}): an edited or made up code is INVALID_TICKET`, async () => {
    const { checkin, b } = await setup(make());
    const forged = signTicket(b.reference, 'some-other-secret');
    assert.equal(await codeOf(checkin.checkIn({ code: forged })), 'INVALID_TICKET');
    assert.equal(await codeOf(checkin.checkIn({ code: 'made-up' })), 'INVALID_TICKET');
    assert.equal(await codeOf(checkin.checkIn({})), 'INVALID_TICKET');
  });

  test(`S15 (${name}): a second scan is a duplicate and shows when it was first used`, async () => {
    const { checkin, b } = await setup(make());
    const { code } = await checkin.ticketFor('ada', b.reference);
    const first = await checkin.checkIn({ code });
    await assert.rejects(() => checkin.checkIn({ code }), (e) =>
      e.code === 'ALREADY_CHECKED_IN' && e.message.includes(first.checkedInAt));
  });

  test(`S15 (${name}): the code of a cancelled booking is rejected`, async () => {
    const { checkin, bookings, b } = await setup(make());
    const { code } = await checkin.ticketFor('ada', b.reference);
    await bookings.cancel('ada', b.reference);
    assert.equal(await codeOf(checkin.checkIn({ code })), 'TICKET_NOT_VALID');
  });

  test(`S14 (${name}): a ticket for a different event is rejected, and an unpaid booking has no ticket`, async () => {
    const { checkin, b } = await setup(make());
    const { code } = await checkin.ticketFor('ada', b.reference);
    assert.equal(await codeOf(checkin.checkIn({ code, eventId: 'another-event' })), 'WRONG_EVENT');

    const unpaid = await setup(make(), { pay: false });
    assert.equal(await codeOf(unpaid.checkin.ticketFor('ada', unpaid.b.reference)), 'INVALID_STATE');
  });

  test(`S15 (${name}): two staff scanning the same code at the same moment admit exactly one`, async () => {
    const { checkin, b } = await setup(make());
    const { code } = await checkin.ticketFor('ada', b.reference);
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => checkin.checkIn({ code })));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(results.filter((r) => r.status === 'rejected' && r.reason.code === 'ALREADY_CHECKED_IN').length, 9);
  });
}

// HTTP: roles are checked on the server
let server;
let base;
before(async () => {
  const repo = new MemoryRepository();
  const auth = createAuthService(repo, { secret: 'login-secret' });
  const checkin = createCheckinService(repo, { ticketSecret: SECRET });
  server = createApp({
    router: buildRouter({
      events: createEventService(repo), bookings: createBookingService(repo, new MockPaymentGateway()),
      auth, guards: createGuards(auth), checkin,
    }),
    publicDir: path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public'),
  });
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

async function post(url, token, body) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(base + url, { method: 'POST', headers, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}

async function signup(email, role) {
  const res = await post('/api/auth/signup', null, { email, password: 'password123', role });
  return res.body.token;
}

test('S14: an attendee account cannot scan a ticket (403 FORBIDDEN)', async () => {
  const attendee = await signup('scanner-att@test.com', 'attendee');
  const res = await post('/api/checkin', attendee, { code: 'x' });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'FORBIDDEN');
});

test('S14: a staff account can scan, and a bad code gives 400 INVALID_TICKET', async () => {
  const staff = await signup('scanner-staff@test.com', 'staff');
  const res = await post('/api/checkin', staff, { code: 'forged' });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'INVALID_TICKET');
  assert.equal((await post('/api/checkin', null, { code: 'x' })).status, 401);
});
