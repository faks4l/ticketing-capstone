import { openDatabase } from '../src/db/connection.js';
import { SqliteRepository } from '../src/repositories/sqlite.js';
import { createEventService } from '../src/services/eventService.js';

const repo = new SqliteRepository(openDatabase());
const events = createEventService(repo);

const samples = [
  { title: 'Lagos Tech Meetup', city: 'Lagos', venue: 'Landmark Centre', startsAt: '2026-12-05T17:00:00Z', price: 500000, capacity: 100 },
  { title: 'Abuja Jazz Night', city: 'Abuja', venue: 'City Hall', startsAt: '2026-12-10T19:00:00Z', price: 300000, capacity: 50 },
  { title: 'Ibadan Food Fair', city: 'Ibadan', venue: 'Cocoa House Grounds', startsAt: '2026-12-12T11:00:00Z', price: 150000, capacity: 200 },
];

for (const s of samples) {
  const event = await events.createEvent('seed-organizer', s);
  await events.addTier('seed-organizer', event.id, { name: 'General', priceCents: s.price, capacity: s.capacity });
  await events.publish('seed-organizer', event.id);
  console.log(`Seeded "${s.title}"`);
}
