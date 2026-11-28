import { DomainError } from './errors.js';
import { newId, newReference } from './ids.js';
import { Queue } from './waitlistQueue.js';
import { requireString, optionalString, requireInteger, requireDate } from './validation.js';

export function createStore() {
  return {
    events: new Map(),
    tiers: new Map(),
    bookings: new Map(),
    bookingsByReference: new Map(),
    waitlists: new Map(),
  };
}

export function seatsLeft(tier) {
  return tier.capacity - tier.sold;
}

function getTier(store, tierId) {
  const tier = store.tiers.get(tierId);
  if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
  return tier;
}

export function createEvent(store, input = {}) {
  const event = {
    id: newId(),
    title: requireString(input.title, 'title'),
    city: requireString(input.city, 'city'),
    venue: optionalString(input.venue, 'venue'),
    startsAt: requireDate(input.startsAt, 'startsAt'),
    status: 'draft',
    tierIds: [],
  };
  store.events.set(event.id, event);
  return event;
}

export function addTier(store, eventId, input = {}) {
  const event = store.events.get(eventId);
  if (!event) throw new DomainError('NOT_FOUND', 'Event not found');

  const tier = {
    id: newId(),
    eventId,
    name: requireString(input.name, 'name'),
    priceCents: requireInteger(input.priceCents, 'priceCents', { min: 0 }),
    capacity: requireInteger(input.capacity, 'capacity', { min: 1 }),
    sold: 0,
  };
  store.tiers.set(tier.id, tier);
  event.tierIds.push(tier.id);
  return tier;
}

export function bookTickets(store, { userId, tierId, quantity } = {}) {
  const user = requireString(userId, 'userId');
  const count = requireInteger(quantity, 'quantity', { min: 1, max: 10 });
  const tier = getTier(store, tierId);

  const left = seatsLeft(tier);
  if (count > left) {
    throw new DomainError('SOLD_OUT', `Only ${left} ticket(s) left in ${tier.name}`);
  }

  tier.sold += count;
  const booking = {
    id: newId(),
    reference: newReference(),
    userId: user,
    tierId,
    quantity: count,
    amountCents: tier.priceCents * count,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  store.bookings.set(booking.id, booking);
  store.bookingsByReference.set(booking.reference, booking);
  return booking;
}

export function findBookingByReference(store, reference) {
  return store.bookingsByReference.get(reference);
}

export function cancelBooking(store, reference) {
  const booking = findBookingByReference(store, reference);
  if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
  if (booking.status === 'cancelled') {
    throw new DomainError('INVALID_STATE', 'Booking is already cancelled');
  }
  const tier = getTier(store, booking.tierId);
  tier.sold -= booking.quantity;
  booking.status = 'cancelled';
  return booking;
}

export function joinWaitlist(store, { userId, tierId, quantity } = {}) {
  const user = requireString(userId, 'userId');
  const count = requireInteger(quantity, 'quantity', { min: 1, max: 10 });
  const tier = getTier(store, tierId);

  if (count <= seatsLeft(tier)) {
    throw new DomainError('NOT_SOLD_OUT', 'There are enough seats, so book them instead');
  }

  if (!store.waitlists.has(tierId)) store.waitlists.set(tierId, new Queue());
  store.waitlists.get(tierId).enqueue({ userId: user, quantity: count });
}

export function nextOnWaitlist(store, tierId) {
  const queue = store.waitlists.get(tierId);
  return queue ? queue.peek() : undefined;
}

export function publishEvent(store, eventId) {
  const event = store.events.get(eventId);
  if (!event) throw new DomainError('NOT_FOUND', 'Event not found');
  if (event.tierIds.length === 0) {
    throw new DomainError('INVALID_STATE', 'Add at least one ticket tier before publishing');
  }
  event.status = 'published';
  return event;
}

export function unpublishEvent(store, eventId) {
  const event = store.events.get(eventId);
  if (!event) throw new DomainError('NOT_FOUND', 'Event not found');
  event.status = 'draft';
  return event;
}

export function listEventSummaries(store, { publishedOnly = true } = {}) {
  const summaries = [];
  for (const event of store.events.values()) {
    if (publishedOnly && event.status !== 'published') continue;

    const tiers = event.tierIds.map((id) => store.tiers.get(id));
    summaries.push({
      id: event.id,
      title: event.title,
      city: event.city,
      venue: event.venue,
      startsAt: event.startsAt,
      status: event.status,
      cheapestPriceCents: tiers.length ? Math.min(...tiers.map((t) => t.priceCents)) : null,
      seatsLeft: tiers.reduce((sum, t) => sum + seatsLeft(t), 0),
    });
  }
  return summaries;
}
