import test from 'node:test';
import assert from 'node:assert/strict';
import { createFakeClock } from '../src/lib/clock.js';
import { MemoryRepository } from '../src/repositories/memory.js';
import { MockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createEventService } from '../src/services/eventService.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createWaitlistService } from '../src/services/waitlistService.js';

const MIN = 60 * 1000;
const OFFER = 10 * MIN;

async function setup(capacity = 1) {
  const repo = new MemoryRepository();
  const clock = createFakeClock(Date.parse('2026-12-01T10:00:00Z'));
  const events = createEventService(repo);
  const bookings = createBookingService(repo, new MockPaymentGateway(), { clock });
  const waitlist = createWaitlistService(repo, { clock, offerMs: OFFER });
  const ev = await events.createEvent('org-1', { title: 'T', city: 'Lagos', startsAt: '2026-12-20T12:00:00Z' });
  const tier = await events.addTier('org-1', ev.id, { name: 'G', priceCents: 1000, capacity });
  await events.publish('org-1', ev.id);
  const owner = await bookings.book('owner', { tierId: tier.id, quantity: capacity });
  return { repo, clock, bookings, waitlist, tier, owner };
}

test('S11: joining a sold-out tier adds you at the end; seats left gives NOT_SOLD_OUT; joining twice is refused', async () => {
  const { repo, waitlist, tier } = await setup();
  const a = await waitlist.join('a', { tierId: tier.id, quantity: 1 });
  await waitlist.join('b', { tierId: tier.id, quantity: 1 });
  assert.deepEqual((await repo.listWaitlist(tier.id)).map((e) => e.userId), ['a', 'b']);
  await assert.rejects(() => waitlist.join('a', { tierId: tier.id, quantity: 1 }), (e) => e.code === 'ALREADY_ON_WAITLIST');
  assert.equal(a.status, 'waiting');

  const open = await setup(3);
  await open.bookings.cancel('owner', open.owner.reference);
  await assert.rejects(() => open.waitlist.join('a', { tierId: open.tier.id, quantity: 1 }), (e) => e.code === 'NOT_SOLD_OUT');
});

test('S12: with A, B, C in line and one seat freed, only A is offered it and the seat is held', async () => {
  const { repo, bookings, waitlist, tier, owner } = await setup();
  for (const u of ['a', 'b', 'c']) await waitlist.join(u, { tierId: tier.id, quantity: 1 });
  await bookings.cancel('owner', owner.reference);
  await waitlist.offerNext(tier.id);

  const line = await repo.listWaitlist(tier.id);
  assert.deepEqual(line.map((e) => `${e.userId}:${e.status}`), ['a:offered', 'b:waiting', 'c:waiting']);
  assert.equal((await repo.getTier(tier.id)).sold, 1);
  await assert.rejects(() => bookings.book('outsider', { tierId: tier.id, quantity: 1 }), (e) => e.code === 'SOLD_OUT');
});

test('S12: if A does not accept in time, the offer expires and the seat passes to B', async () => {
  const { repo, clock, bookings, waitlist, tier, owner } = await setup();
  const a = await waitlist.join('a', { tierId: tier.id, quantity: 1 });
  await waitlist.join('b', { tierId: tier.id, quantity: 1 });
  await bookings.cancel('owner', owner.reference);
  await waitlist.offerNext(tier.id);

  clock.advance(OFFER + MIN);
  assert.equal(await waitlist.expireOffers(), 1);
  assert.equal((await repo.getWaitlistEntry(a.id)).status, 'expired');
  const line = await repo.listWaitlist(tier.id);
  assert.deepEqual(line.map((e) => `${e.userId}:${e.status}`), ['b:offered']);
  assert.equal((await repo.getTier(tier.id)).sold, 1);
});

test('S12: accepting an expired offer gives OFFER_EXPIRED; accepting in time makes a pending booking', async () => {
  const { repo, clock, bookings, waitlist, tier, owner } = await setup();
  const a = await waitlist.join('a', { tierId: tier.id, quantity: 1 });
  await bookings.cancel('owner', owner.reference);
  await waitlist.offerNext(tier.id);

  const booking = await waitlist.accept('a', a.id);
  assert.equal(booking.status, 'pending');
  assert.equal(booking.userId, 'a');
  assert.equal((await repo.getTier(tier.id)).sold, 1);

  const late = await setup();
  const b = await late.waitlist.join('b', { tierId: late.tier.id, quantity: 1 });
  await late.bookings.cancel('owner', late.owner.reference);
  await late.waitlist.offerNext(late.tier.id);
  late.clock.advance(OFFER + MIN);
  await assert.rejects(() => late.waitlist.accept('b', b.id), (e) => e.code === 'OFFER_EXPIRED');
  assert.equal((await late.repo.getTier(late.tier.id)).sold, 0);
});
