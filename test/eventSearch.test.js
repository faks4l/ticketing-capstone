import test from 'node:test';
import assert from 'node:assert/strict';
import { filterEvents, sortEvents, searchEvents } from '../src/domain/eventSearch.js';

function ev(id, title, city, startsAt, cheapestPriceCents, seatsLeft = 10, venue = '') {
  return { id, title, city, venue, startsAt, cheapestPriceCents, seatsLeft };
}

const list = () => [
  ev('1', 'Lagos Tech Meetup', 'Lagos', '2026-12-05T17:00:00Z', 500000, 10, 'Landmark'),
  ev('2', 'Abuja Jazz Night', 'Abuja', '2026-12-05T19:00:00Z', 300000, 0, 'City Hall'),
  ev('3', 'Free Expo', 'Lagos', '2026-12-01T10:00:00Z', null, 50),
];

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

test('S05: search by text ignores case', () => {
  assert.deepEqual(filterEvents(list(), { q: 'JAZZ' }).map((e) => e.id), ['2']);
});

test('S05: text search also matches the venue', () => {
  assert.deepEqual(filterEvents(list(), { q: 'landmark' }).map((e) => e.id), ['1']);
});

test('S05: city filter ignores case', () => {
  assert.deepEqual(filterEvents(list(), { city: 'lagos' }).map((e) => e.id), ['1', '3']);
});

test('S05: max price with sort by price gives cheapest first and leaves out events with no tiers', () => {
  const out = searchEvents(list(), { maxPriceCents: 500000 }, 'price');
  assert.deepEqual(out.map((e) => e.id), ['2', '1']);
});

test('S05: events on the same day stay in title order when sorted by date', () => {
  const same = [
    ev('a', 'Zebra Fest', 'Lagos', '2026-12-05T17:00:00Z', 100),
    ev('b', 'Apple Fest', 'Lagos', '2026-12-05T17:00:00Z', 100),
    ev('c', 'Early Bird', 'Lagos', '2026-12-01T09:00:00Z', 100),
  ];
  assert.deepEqual(sortEvents(same, 'date').map((e) => e.id), ['c', 'b', 'a']);
});

test('S05: a date only "to" includes the whole day', () => {
  const out = filterEvents(list(), { to: '2026-12-05' });
  assert.deepEqual(out.map((e) => e.id), ['1', '2', '3']);
  assert.deepEqual(filterEvents(list(), { to: '2026-12-04' }).map((e) => e.id), ['3']);
});

test('filter by from date and by only available', () => {
  assert.deepEqual(filterEvents(list(), { from: '2026-12-05' }).map((e) => e.id), ['1', '2']);
  assert.deepEqual(filterEvents(list(), { onlyAvailable: true }).map((e) => e.id), ['1', '3']);
});

test('sort by availability puts the most seats first', () => {
  assert.deepEqual(sortEvents(list(), 'availability').map((e) => e.id), ['3', '1', '2']);
});

test('S05: a bad date, a bad price or an unknown sort gives VALIDATION', () => {
  assert.equal(code(() => filterEvents(list(), { from: 'yesterday' })), 'VALIDATION');
  assert.equal(code(() => filterEvents(list(), { maxPriceCents: 12.5 })), 'VALIDATION');
  assert.equal(code(() => sortEvents(list(), 'random')), 'VALIDATION');
});

test('S05: the original list is unchanged after filtering and sorting', () => {
  const input = list();
  const before = JSON.stringify(input);
  searchEvents(input, { city: 'Lagos' }, 'price');
  assert.equal(JSON.stringify(input), before);
});

test('an empty list gives an empty list', () => {
  assert.deepEqual(searchEvents([], { city: 'Lagos' }, 'date'), []);
});
