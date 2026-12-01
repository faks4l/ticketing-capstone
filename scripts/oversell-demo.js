import { openDatabase } from '../src/db/connection.js';
import { SqliteRepository } from '../src/repositories/sqlite.js';
import { MockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createEventService } from '../src/services/eventService.js';
import { createBookingService } from '../src/services/bookingService.js';

const db = openDatabase(':memory:');
const repo = new SqliteRepository(db);
const events = createEventService(repo);
const bookings = createBookingService(repo, new MockPaymentGateway());

const event = await events.createEvent('org-1', { title: 'Last Seat Show', city: 'Lagos', startsAt: '2026-12-05T17:00:00Z' });
const tier = await events.addTier('org-1', event.id, { name: 'General', priceCents: 100000, capacity: 10 });
await events.publish('org-1', event.id);
await bookings.book('early-bird', { tierId: tier.id, quantity: 9 });
console.log('Seats left before the rush: 1\n');

const results = await Promise.allSettled(
  Array.from({ length: 50 }, (_, i) => bookings.book(`user-${i}`, { tierId: tier.id, quantity: 1 })),
);

const succeeded = results.filter((r) => r.status === 'fulfilled').length;
const soldOut = results.filter((r) => r.status === 'rejected' && r.reason.code === 'SOLD_OUT').length;
const row = db.prepare('SELECT sold, capacity FROM ticket_tiers WHERE id = ?').get(tier.id);
const count = db.prepare('SELECT COUNT(*) AS n, SUM(quantity) AS seats FROM bookings WHERE tier_id = ?').get(tier.id);

console.log(`Succeeded: ${succeeded}`);
console.log(`SOLD_OUT:  ${soldOut}`);
console.log(`Column sold says: ${row.sold} of ${row.capacity}`);
console.log(`Bookings in the table: ${count.n} bookings holding ${count.seats} seats, for ${row.capacity} seats`);
