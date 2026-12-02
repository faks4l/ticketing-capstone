import test from 'node:test';
import assert from 'node:assert/strict';
import { createFakeClock } from '../src/lib/clock.js';
import { MemoryRepository } from '../src/repositories/memory.js';
import { MockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createEventService } from '../src/services/eventService.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createWaitlistService } from '../src/services/waitlistService.js';
import { runMaintenance } from '../src/jobs/maintenance.js';

const MIN = 60 * 1000;

test('an expired unpaid hold frees its seats and they are offered to the first person on the waitlist', async () => {
  const repo = new MemoryRepository();
  const clock = createFakeClock(Date.parse('2026-12-01T10:00:00Z'));
  const waitlist = createWaitlistService(repo, { clock, offerMs: 10 * MIN });
  const events = createEventService(repo);
  const bookings = createBookingService(repo, new MockPaymentGateway(), { clock, holdMs: 5 * MIN, onSeatsFreed: waitlist.offerNext });
  const ev = await events.createEvent('org-1', { title: 'T', city: 'Lagos', startsAt: '2026-12-20T12:00:00Z' });
  const tier = await events.addTier('org-1', ev.id, { name: 'G', priceCents: 1000, capacity: 1 });
  await events.publish('org-1', ev.id);

  await bookings.book('owner', { tierId: tier.id, quantity: 1 });
  await waitlist.join('a', { tierId: tier.id, quantity: 1 });
  clock.advance(6 * MIN);

  const result = await runMaintenance(repo, waitlist, { clock, holdMs: 5 * MIN });
  assert.equal(result.bookings, 1);
  const line = await repo.listWaitlist(tier.id);
  assert.deepEqual(line.map((e) => `${e.userId}:${e.status}`), ['a:offered']);
  assert.equal((await repo.getTier(tier.id)).sold, 1);
});

test('cancelling a booking offers the freed seat straight away', async () => {
  const repo = new MemoryRepository();
  const clock = createFakeClock(Date.parse('2026-12-01T10:00:00Z'));
  const waitlist = createWaitlistService(repo, { clock });
  const events = createEventService(repo);
  const bookings = createBookingService(repo, new MockPaymentGateway(), { clock, onSeatsFreed: waitlist.offerNext });
  const ev = await events.createEvent('org-1', { title: 'T', city: 'Lagos', startsAt: '2026-12-20T12:00:00Z' });
  const tier = await events.addTier('org-1', ev.id, { name: 'G', priceCents: 1000, capacity: 1 });
  await events.publish('org-1', ev.id);

  const b = await bookings.book('owner', { tierId: tier.id, quantity: 1 });
  await waitlist.join('a', { tierId: tier.id, quantity: 1 });
  await bookings.cancel('owner', b.reference);

  const line = await repo.listWaitlist(tier.id);
  assert.deepEqual(line.map((e) => `${e.userId}:${e.status}`), ['a:offered']);
});
