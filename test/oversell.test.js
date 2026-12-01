import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db/connection.js';
import { SqliteRepository } from '../src/repositories/sqlite.js';
import { MemoryRepository } from '../src/repositories/memory.js';
import { MockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createEventService } from '../src/services/eventService.js';
import { createBookingService } from '../src/services/bookingService.js';

async function setup(repo, capacity) {
  const events = createEventService(repo);
  const bookings = createBookingService(repo, new MockPaymentGateway());
  const event = await events.createEvent('org-1', { title: 'Rush', city: 'Lagos', startsAt: '2026-12-05T17:00:00Z' });
  const tier = await events.addTier('org-1', event.id, { name: 'General', priceCents: 100000, capacity });
  await events.publish('org-1', event.id);
  return { bookings, tier };
}

async function rush(bookings, tierId, people, quantity = 1) {
  const results = await Promise.allSettled(
    Array.from({ length: people }, (_, i) => bookings.book(`user-${i}`, { tierId, quantity })),
  );
  return {
    ok: results.filter((r) => r.status === 'fulfilled').length,
    soldOut: results.filter((r) => r.status === 'rejected' && r.reason.code === 'SOLD_OUT').length,
  };
}

test('S08 (SQLite): 50 attendees for the last seat give exactly 1 success and 49 SOLD_OUT', async () => {
  const db = openDatabase(':memory:');
  const { bookings, tier } = await setup(new SqliteRepository(db), 10);
  await bookings.book('early-bird', { tierId: tier.id, quantity: 9 });

  const { ok, soldOut } = await rush(bookings, tier.id, 50);
  assert.equal(ok, 1);
  assert.equal(soldOut, 49);

  const row = db.prepare('SELECT COALESCE(SUM(quantity), 0) AS seats FROM bookings WHERE tier_id = ?').get(tier.id);
  assert.equal(row.seats, 10);
  assert.equal(db.prepare('SELECT sold FROM ticket_tiers WHERE id = ?').get(tier.id).sold, 10);
});

test('S08 (SQLite): seats sold never go above capacity when people ask for several at once', async () => {
  const db = openDatabase(':memory:');
  const { bookings, tier } = await setup(new SqliteRepository(db), 10);

  await rush(bookings, tier.id, 30, 3);

  const row = db.prepare('SELECT SUM(quantity) AS seats FROM bookings WHERE tier_id = ?').get(tier.id);
  assert.ok(row.seats <= 10, `${row.seats} seats booked for 10`);
  assert.equal(row.seats, 9);
});

test('S08 (SQLite): a seat freed by a cancellation can be won by exactly one person', async () => {
  const db = openDatabase(':memory:');
  const { bookings, tier } = await setup(new SqliteRepository(db), 1);
  const first = await bookings.book('ada', { tierId: tier.id, quantity: 1 });
  await bookings.cancel('ada', first.reference);

  const { ok, soldOut } = await rush(bookings, tier.id, 20);
  assert.equal(ok, 1);
  assert.equal(soldOut, 19);
});

test('S08 (memory): the in-memory repository keeps the same promise', async () => {
  const repo = new MemoryRepository();
  const { bookings, tier } = await setup(repo, 10);
  await bookings.book('early-bird', { tierId: tier.id, quantity: 9 });

  const { ok, soldOut } = await rush(bookings, tier.id, 50);
  assert.equal(ok, 1);
  assert.equal(soldOut, 49);
});
