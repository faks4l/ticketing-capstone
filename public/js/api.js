import { events } from './mockData.js';

const bookings = new Map();

function delay(value) {
  return new Promise((resolve) => setTimeout(() => resolve(value), 150));
}

function fail(code, message) {
  const err = new Error(message);
  err.code = code;
  return Promise.reject(err);
}

function withSeatsLeft(tier) {
  return { ...tier, seatsLeft: tier.capacity - tier.sold };
}

function summarise(event) {
  return {
    id: event.id,
    title: event.title,
    city: event.city,
    venue: event.venue,
    startsAt: event.startsAt,
    cheapestPriceCents: Math.min(...event.tiers.map((t) => t.priceCents)),
    seatsLeft: event.tiers.reduce((sum, t) => sum + (t.capacity - t.sold), 0),
  };
}

export function listEvents({ q = '', city = '', maxPriceCents, sort = 'date' } = {}) {
  let list = events.map(summarise);
  if (q) list = list.filter((e) => (e.title + ' ' + e.venue).toLowerCase().includes(q.toLowerCase()));
  if (city) list = list.filter((e) => e.city.toLowerCase() === city.toLowerCase());
  if (maxPriceCents !== undefined && maxPriceCents !== '') {
    list = list.filter((e) => e.cheapestPriceCents <= Number(maxPriceCents));
  }
  const by = {
    date: (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt),
    price: (a, b) => a.cheapestPriceCents - b.cheapestPriceCents,
    availability: (a, b) => b.seatsLeft - a.seatsLeft,
  };
  list.sort(by[sort] ?? by.date);
  return delay({ events: list });
}

export function getEvent(id) {
  const event = events.find((e) => e.id === id);
  if (!event) return fail('NOT_FOUND', 'Event not found');
  return delay({ ...event, tiers: event.tiers.map(withSeatsLeft) });
}

export function createBooking({ tierId, quantity }) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
    return fail('VALIDATION', 'Choose 1 to 10 tickets');
  }
  for (const event of events) {
    const tier = event.tiers.find((t) => t.id === tierId);
    if (!tier) continue;
    const left = tier.capacity - tier.sold;
    if (quantity > left) return fail('SOLD_OUT', `Only ${left} ticket(s) left in ${tier.name}`);
    tier.sold += quantity;
    const booking = {
      reference: Math.random().toString(36).slice(2, 10).toUpperCase(),
      tierId,
      eventTitle: event.title,
      tierName: tier.name,
      quantity,
      amountCents: tier.priceCents * quantity,
      status: 'pending',
      holdUntil: Date.now() + 5 * 60 * 1000,
    };
    bookings.set(booking.reference, booking);
    return delay({ ...booking });
  }
  return fail('NOT_FOUND', 'Ticket tier not found');
}

export function pay(reference, { paymentToken }) {
  const booking = bookings.get(reference);
  if (!booking) return fail('NOT_FOUND', 'Booking not found');
  if (booking.status !== 'pending') return fail('INVALID_TRANSITION', `A ${booking.status} booking cannot be paid`);
  if (paymentToken === 'tok_declined') return fail('PAYMENT_DECLINED', 'The card was declined');
  booking.status = 'paid';
  return delay({ ...booking });
}
