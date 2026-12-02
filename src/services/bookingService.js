import { DomainError } from '../domain/errors.js';
import { newId, newReference } from '../domain/ids.js';
import { requireString, requireInteger } from '../domain/validation.js';
import { assertTransition } from '../domain/bookingStateMachine.js';

function requireUser(userId) {
  if (!userId) throw new DomainError('UNAUTHENTICATED', 'Please say who you are');
  return userId;
}

export function createBookingService(repo, gateway) {
  const payingNow = new Set();

  async function ownBooking(userId, reference) {
    requireUser(userId);
    const booking = await repo.getBookingByReference(reference);
    if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
    if (booking.userId !== userId) {
      throw new DomainError('FORBIDDEN', 'This is not your booking');
    }
    return booking;
  }

  return {
    async book(userId, input = {}) {
      requireUser(userId);
      const tierId = requireString(input.tierId, 'tierId');
      const quantity = requireInteger(input.quantity, 'quantity', { min: 1, max: 10 });

      const tier = await repo.getTier(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      const event = await repo.getEvent(tier.eventId);
      if (!event || event.status !== 'published') {
        throw new DomainError('INVALID_STATE', 'This event is not open for booking');
      }

      const won = await repo.reserveSeats(tierId, quantity);
      if (!won) {
        const left = tier.capacity - tier.sold;
        throw new DomainError('SOLD_OUT', `Only ${left} ticket(s) left in ${tier.name}`);
      }

      try {
        return await repo.saveBooking({
          id: newId(),
          reference: newReference(),
          userId,
          tierId,
          quantity,
          amountCents: tier.priceCents * quantity,
          status: 'pending',
          createdAt: new Date().toISOString(),
        });
      } catch (err) {
        await repo.releaseSeats(tierId, quantity);
        throw err;
      }
    },

    async listMine(userId) {
      requireUser(userId);
      const result = [];
      for (const booking of await repo.listBookingsForUser(userId)) {
        const tier = await repo.getTier(booking.tierId);
        const event = tier ? await repo.getEvent(tier.eventId) : null;
        result.push({ ...booking, tierName: tier?.name, eventTitle: event?.title, startsAt: event?.startsAt });
      }
      return result;
    },

    async get(userId, reference) {
      return ownBooking(userId, reference);
    },

    async pay(userId, reference, input = {}) {
      const token = requireString(input.paymentToken, 'paymentToken');
      const booking = await ownBooking(userId, reference);
      assertTransition(booking.status, 'paid');

      if (payingNow.has(reference)) {
        throw new DomainError('INVALID_STATE', 'A payment for this booking is already in progress');
      }
      payingNow.add(reference);
      try {
        const result = await gateway.charge({ token, amountCents: booking.amountCents, reference });
        if (!result.ok) {
          throw new DomainError('PAYMENT_DECLINED', 'The card was declined');
        }
        const changed = await repo.updateBookingStatus(reference, 'pending', 'paid');
        if (!changed) throw new DomainError('INVALID_STATE', 'The booking changed while paying');
        return repo.getBookingByReference(reference);
      } finally {
        payingNow.delete(reference);
      }
    },

    async cancel(userId, reference) {
      const booking = await ownBooking(userId, reference);
      if (booking.status === 'paid') {
        throw new DomainError('INVALID_STATE', 'Paid bookings need a refund, which arrives in Build 8');
      }
      assertTransition(booking.status, 'cancelled');
      const changed = await repo.updateBookingStatus(reference, 'pending', 'cancelled');
      if (!changed) throw new DomainError('INVALID_STATE', 'The booking changed while cancelling');
      await repo.releaseSeats(booking.tierId, booking.quantity);
      return repo.getBookingByReference(reference);
    },
  };
}
