import {
  createStore,
  createEvent,
  addTier,
  bookTickets,
  cancelBooking,
  findBookingByReference,
  joinWaitlist,
  nextOnWaitlist,
  seatsLeft,
} from '../src/domain/inventory.js';

const store = createStore();

const event = createEvent(store, {
  title: 'Lagos Tech Meetup',
  city: 'Lagos',
  venue: 'Landmark Centre',
  startsAt: '2026-12-05T17:00:00Z',
});
const tier = addTier(store, event.id, { name: 'General', priceCents: 500000, capacity: 3 });
console.log(`Created "${event.title}" with ${tier.capacity} seats in ${tier.name}.\n`);

function attempt(label, action) {
  try {
    const result = action();
    console.log(`OK    ${label}`);
    return result;
  } catch (err) {
    console.log(`FAIL  ${label} -> ${err.code}: ${err.message}`);
  }
}

const adaBooking = attempt('Ada books 2 tickets', () =>
  bookTickets(store, { userId: 'ada', tierId: tier.id, quantity: 2 }));
attempt('Bayo books 2 tickets (only 1 left)', () =>
  bookTickets(store, { userId: 'bayo', tierId: tier.id, quantity: 2 }));
attempt('Bayo books 1 ticket', () =>
  bookTickets(store, { userId: 'bayo', tierId: tier.id, quantity: 1 }));

console.log(`\nSeats left: ${seatsLeft(tier)}\n`);

attempt('Chidi joins the waitlist for 2 seats', () =>
  joinWaitlist(store, { userId: 'chidi', tierId: tier.id, quantity: 2 }));
attempt('Dayo joins the waitlist for 1 seat', () =>
  joinWaitlist(store, { userId: 'dayo', tierId: tier.id, quantity: 1 }));

console.log(`\nLooking Ada's booking up by reference ${adaBooking.reference}:`);
console.log(findBookingByReference(store, adaBooking.reference));

console.log('');
attempt('Ada cancels', () => cancelBooking(store, adaBooking.reference));
console.log(`Seats left: ${seatsLeft(tier)}`);
console.log('Next on the waitlist:', nextOnWaitlist(store, tier.id));
