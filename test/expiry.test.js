import test from 'node:test';
import assert from 'node:assert/strict';
import { createFakeClock } from '../src/lib/clock.js';
import { MemoryRepository } from '../src/repositories/memory.js';
import { MockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createEventService } from '../src/services/eventService.js';
import { createBookingService } from '../src/services/bookingService.js';
import { expirePendingBookings } from '../src/jobs/maintenance.js';

const MIN = 60 * 1000;
const HOLD = 5 * MIN;

async function setup() {
  const repo = new MemoryRepository();
  const clock = createFakeClock(Date.parse('2026-12-01T10:00:00Z'));
  const events = createEventService(repo);
  const bookings = createBookingService(repo, new MockPaymentGateway(), { clock, holdMs: HOLD });
  const ev = await events.createEvent('org-1', { title: 'T', city: 'Lagos', startsAt: '2026-12-20T12:00:00Z' });
  const tier = await events.addTier('org-1', ev.id, { name: 'G', priceCents: 1000, capacity: 5 });
  await events.publish('org-1', ev.id);
  return { repo, clock, bookings, tier };
}

test('S10: a pending booking older than the hold is cancelled and its seats released once', async () => {
  const { repo, clock, bookings, tier } = await setup();
  const b = await bookings.book('ada', { tierId: tier.id, quantity: 2 });
  clock.advance(HOLD + 1000);
  assert.equal(await expirePendingBookings(repo, { clock, holdMs: HOLD }), 1);
  assert.equal((await repo.getBookingByReference(b.reference)).status, 'cancelled');
  assert.equal((await repo.getTier(tier.id)).sold, 0);
  assert.equal(await expirePendingBookings(repo, { clock, holdMs: HOLD }), 0);
  assert.equal((await repo.getTier(tier.id)).sold, 0);
});

test('S10: a booking inside the hold time is left alone', async () => {
  const { repo, clock, bookings, tier } = await setup();
  await bookings.book('ada', { tierId: tier.id, quantity: 1 });
  clock.advance(HOLD - 1000);
  assert.equal(await expirePendingBookings(repo, { clock, holdMs: HOLD }), 0);
  assert.equal((await repo.getTier(tier.id)).sold, 1);
});

test('S10: paying an expired booking gives BOOKING_EXPIRED', async () => {
  const { clock, bookings, tier } = await setup();
  const b = await bookings.book('ada', { tierId: tier.id, quantity: 1 });
  clock.advance(HOLD + 1000);
  await assert.rejects(
    () => bookings.pay('ada', b.reference, { paymentToken: 'tok_success' }),
    (e) => e.code === 'BOOKING_EXPIRED',
  );
});

test('S10: a paid booking is not touched by the expiry job', async () => {
  const { repo, clock, bookings, tier } = await setup();
  const b = await bookings.book('ada', { tierId: tier.id, quantity: 2 });
  await bookings.pay('ada', b.reference, { paymentToken: 'tok_success' });
  clock.advance(HOLD * 10);
  assert.equal(await expirePendingBookings(repo, { clock, holdMs: HOLD }), 0);
  assert.equal((await repo.getBookingByReference(b.reference)).status, 'paid');
  assert.equal((await repo.getTier(tier.id)).sold, 2);
});
