import { performance } from 'node:perf_hooks';
import { newId, newReference } from '../src/domain/ids.js';

const COUNT = 100_000;
const LOOKUPS = 1_000;

const bookingsArray = [];
const bookingsMap = new Map();

for (let i = 0; i < COUNT; i++) {
  const booking = { id: newId(), reference: newReference(), quantity: 1 };
  bookingsArray.push(booking);
  bookingsMap.set(booking.reference, booking);
}

const target = bookingsArray[COUNT - 1].reference;

let start = performance.now();
for (let i = 0; i < LOOKUPS; i++) {
  bookingsArray.find((b) => b.reference === target);
}
const arrayMs = performance.now() - start;

start = performance.now();
for (let i = 0; i < LOOKUPS; i++) {
  bookingsMap.get(target);
}
const mapMs = performance.now() - start;

console.log(`${COUNT} bookings, ${LOOKUPS} lookups of the last one`);
console.log(`Array.find: ${arrayMs.toFixed(2)} ms`);
console.log(`Map.get:    ${mapMs.toFixed(2)} ms`);
console.log(`Map was about ${Math.round(arrayMs / Math.max(mapMs, 0.001))} times faster`);
