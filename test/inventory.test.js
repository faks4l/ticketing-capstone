import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createStore, createEvent, addTier, publishEvent, unpublishEvent,
  listEventSummaries, bookTickets, cancelBooking, findBookingByReference, seatsLeft,
} from '../src/domain/inventory.js';

function makeEvent(store, overrides = {}) {
  return createEvent(store, {
    title: 'Lagos Tech Meetup', city: 'Lagos', venue: 'Landmark Centre',
    startsAt: '2026-12-05T17:00:00Z', ...overrides,
  });
}

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

test('S02: a new event is a draft with an id and is not on the public list', () => {
  const s = createStore();
  const e = makeEvent(s);
  assert.equal(e.status, 'draft');
  assert.ok(e.id);
  assert.equal(listEventSummaries(s).length, 0);
});

test('S02: a missing title or city, or a bad date, gives VALIDATION and saves nothing', () => {
  const s = createStore();
  assert.equal(code(() => makeEvent(s, { title: '' })), 'VALIDATION');
  assert.equal(code(() => makeEvent(s, { city: undefined })), 'VALIDATION');
  assert.equal(code(() => makeEvent(s, { startsAt: 'not a date' })), 'VALIDATION');
  assert.equal(s.events.size, 0);
});

test('S03: a tier starts with 0 sold and every seat left', () => {
  const s = createStore();
  const e = makeEvent(s);
  const t = addTier(s, e.id, { name: 'General', priceCents: 500000, capacity: 100 });
  assert.equal(t.sold, 0);
  assert.equal(seatsLeft(t), 100);
});

test('S03: a bad price or capacity gives VALIDATION', () => {
  const s = createStore();
  const e = makeEvent(s);
  assert.equal(code(() => addTier(s, e.id, { name: 'G', priceCents: 10.5, capacity: 5 })), 'VALIDATION');
  assert.equal(code(() => addTier(s, e.id, { name: 'G', priceCents: 100, capacity: 0 })), 'VALIDATION');
});

test('S03: an unknown event gives NOT_FOUND', () => {
  const s = createStore();
  assert.equal(code(() => addTier(s, 'nope', { name: 'G', priceCents: 100, capacity: 5 })), 'NOT_FOUND');
});

test('S04: publishing an event with a tier puts it on the public list', () => {
  const s = createStore();
  const e = makeEvent(s);
  addTier(s, e.id, { name: 'General', priceCents: 500000, capacity: 10 });
  publishEvent(s, e.id);
  assert.equal(e.status, 'published');
  assert.equal(listEventSummaries(s).length, 1);
});

test('S04: publishing an event with no tiers gives INVALID_STATE and it stays a draft', () => {
  const s = createStore();
  const e = makeEvent(s);
  assert.equal(code(() => publishEvent(s, e.id)), 'INVALID_STATE');
  assert.equal(e.status, 'draft');
});

test('S04: unpublishing takes the event off the public list', () => {
  const s = createStore();
  const e = makeEvent(s);
  addTier(s, e.id, { name: 'General', priceCents: 500000, capacity: 10 });
  publishEvent(s, e.id);
  unpublishEvent(s, e.id);
  assert.equal(e.status, 'draft');
  assert.equal(listEventSummaries(s).length, 0);
});

test('S06: booking 2 of 3 seats makes a pending booking priced in whole cents', () => {
  const s = createStore();
  const e = makeEvent(s);
  const t = addTier(s, e.id, { name: 'General', priceCents: 500000, capacity: 3 });
  const b = bookTickets(s, { userId: 'ada', tierId: t.id, quantity: 2 });
  assert.equal(b.status, 'pending');
  assert.equal(b.amountCents, 1000000);
  assert.equal(seatsLeft(t), 1);
});

test('S06: booking more than is left gives SOLD_OUT and changes nothing', () => {
  const s = createStore();
  const e = makeEvent(s);
  const t = addTier(s, e.id, { name: 'General', priceCents: 500000, capacity: 1 });
  assert.equal(code(() => bookTickets(s, { userId: 'ada', tierId: t.id, quantity: 2 })), 'SOLD_OUT');
  assert.equal(seatsLeft(t), 1);
  assert.equal(s.bookings.size, 0);
});

test('S06: a quantity of 0, -1, 1.5 or 11 gives VALIDATION', () => {
  const s = createStore();
  const e = makeEvent(s);
  const t = addTier(s, e.id, { name: 'General', priceCents: 100, capacity: 50 });
  for (const quantity of [0, -1, 1.5, 11]) {
    assert.equal(code(() => bookTickets(s, { userId: 'ada', tierId: t.id, quantity })), 'VALIDATION');
  }
});

test('the last ticket can be booked, then the tier is sold out', () => {
  const s = createStore();
  const e = makeEvent(s);
  const t = addTier(s, e.id, { name: 'General', priceCents: 100, capacity: 1 });
  bookTickets(s, { userId: 'ada', tierId: t.id, quantity: 1 });
  assert.equal(code(() => bookTickets(s, { userId: 'bayo', tierId: t.id, quantity: 1 })), 'SOLD_OUT');
});

test('cancelling gives the seats back, and cancelling twice is refused', () => {
  const s = createStore();
  const e = makeEvent(s);
  const t = addTier(s, e.id, { name: 'General', priceCents: 100, capacity: 3 });
  const b = bookTickets(s, { userId: 'ada', tierId: t.id, quantity: 2 });
  cancelBooking(s, b.reference);
  assert.equal(seatsLeft(t), 3);
  assert.equal(code(() => cancelBooking(s, b.reference)), 'INVALID_STATE');
  assert.equal(seatsLeft(t), 3);
});

test('a booking can be found by its reference', () => {
  const s = createStore();
  const e = makeEvent(s);
  const t = addTier(s, e.id, { name: 'General', priceCents: 100, capacity: 3 });
  const b = bookTickets(s, { userId: 'ada', tierId: t.id, quantity: 1 });
  assert.equal(findBookingByReference(s, b.reference).id, b.id);
  assert.equal(findBookingByReference(s, 'NOPE'), undefined);
});
