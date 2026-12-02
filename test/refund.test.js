import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateRefund } from '../src/domain/refundPolicy.js';
import { createFakeClock } from '../src/lib/clock.js';
import { MemoryRepository } from '../src/repositories/memory.js';
import { MockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createEventService } from '../src/services/eventService.js';
import { createBookingService } from '../src/services/bookingService.js';

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const START = '2026-12-20T12:00:00Z';
const S = Date.parse(START);

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

test('S09 boundaries: 100% at 7 days or more, 50% at 2 days or more, else 0%', () => {
  const pct = (before) => calculateRefund({ amountCents: 1000, startsAt: START, now: S - before }).percent;
  assert.equal(pct(10 * DAY), 100);
  assert.equal(pct(7 * DAY), 100);
  assert.equal(pct(7 * DAY - HOUR), 50);
  assert.equal(pct(3 * DAY), 50);
  assert.equal(pct(2 * DAY), 50);
  assert.equal(pct(2 * DAY - HOUR), 0);
  assert.equal(pct(DAY), 0);
});

test('an event that has started throws EVENT_STARTED, and cents round down', () => {
  assert.equal(code(() => calculateRefund({ amountCents: 1000, startsAt: START, now: S })), 'EVENT_STARTED');
  assert.equal(calculateRefund({ amountCents: 1000001, startsAt: START, now: S - 3 * DAY }).refundCents, 500000);
});

async function setup(daysBefore) {
  const repo = new MemoryRepository();
  const gateway = new MockPaymentGateway();
  const clock = createFakeClock(S - daysBefore * DAY);
  const events = createEventService(repo);
  const bookings = createBookingService(repo, gateway, { clock });
  const ev = await events.createEvent('org-1', { title: 'T', city: 'Lagos', startsAt: START });
  const tier = await events.addTier('org-1', ev.id, { name: 'G', priceCents: 100000, capacity: 5 });
  await events.publish('org-1', ev.id);
  const b = await bookings.book('ada', { tierId: tier.id, quantity: 2 });
  await bookings.pay('ada', b.reference, { paymentToken: 'tok_success' });
  return { repo, gateway, bookings, tier, b };
}

test('S09: 10 days away refunds 100% and releases the seats', async () => {
  const { repo, gateway, bookings, tier, b } = await setup(10);
  const res = await bookings.cancel('ada', b.reference);
  assert.equal(res.status, 'cancelled');
  assert.equal(res.refund.refundCents, 200000);
  assert.equal(gateway.refunds[0].amountCents, 200000);
  assert.equal((await repo.getTier(tier.id)).sold, 0);
});

test('S09: 3 days away refunds 50%', async () => {
  const { gateway, bookings, b } = await setup(3);
  const res = await bookings.cancel('ada', b.reference);
  assert.equal(res.refund.refundCents, 100000);
  assert.equal(gateway.refunds.length, 1);
});

test('S09: 1 day away refunds nothing but still releases the seats', async () => {
  const { repo, gateway, bookings, tier, b } = await setup(1);
  const res = await bookings.cancel('ada', b.reference);
  assert.equal(res.refund.refundCents, 0);
  assert.equal(gateway.refunds.length, 0);
  assert.equal((await repo.getTier(tier.id)).sold, 0);
});

test('S09: cancelling twice is refused and seats are not released twice', async () => {
  const { repo, bookings, tier, b } = await setup(10);
  await bookings.cancel('ada', b.reference);
  await assert.rejects(() => bookings.cancel('ada', b.reference), (e) => e.code === 'INVALID_TRANSITION');
  assert.equal((await repo.getTier(tier.id)).sold, 0);
});

test('S09: two cancels at the same moment release the seats once and refund once', async () => {
  const { repo, gateway, bookings, tier, b } = await setup(10);
  const results = await Promise.allSettled([
    bookings.cancel('ada', b.reference),
    bookings.cancel('ada', b.reference),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(gateway.refunds.length, 1);
  assert.equal((await repo.getTier(tier.id)).sold, 0);
});
