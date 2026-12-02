import { DomainError } from '../domain/errors.js';
import { newId, newReference } from '../domain/ids.js';
import { requireString, requireInteger } from '../domain/validation.js';
import { assertTransition } from '../domain/bookingStateMachine.js';
import { calculateRefund } from '../domain/refundPolicy.js';
import { systemClock } from '../lib/clock.js';

function requireUser(userId) {
  if (!userId) throw new DomainError('UNAUTHENTICATED', 'Please say who you are');
  return userId;
}

export function createBookingService(repo, gateway, { clock = systemClock, holdMs = 5 * 60 * 1000, onSeatsFreed = async () => {} } = {}) {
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
          createdAt: new Date(clock.now()).toISOString(),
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
      if (Date.parse(booking.createdAt) + holdMs <= clock.now()) {
        throw new DomainError('BOOKING_EXPIRED', 'The hold on this booking has expired');
      }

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

    // What a cancel would refund right now, so the screen can show it first.
    async refundPreview(userId, reference) {
      const booking = await ownBooking(userId, reference);
      if (booking.status === 'pending') return { percent: 0, refundCents: 0, needsRefund: false };
      assertTransition(booking.status, 'cancelled');
      const tier = await repo.getTier(booking.tierId);
      const event = await repo.getEvent(tier.eventId);
      const refund = calculateRefund({
        amountCents: booking.amountCents, startsAt: event.startsAt, now: clock.now(),
      });
      return { ...refund, needsRefund: true };
    },

    async cancel(userId, reference) {
      const booking = await ownBooking(userId, reference);
      assertTransition(booking.status, 'cancelled');

      let refund = { percent: 0, refundCents: 0 };
      if (booking.status === 'paid') {
        const tier = await repo.getTier(booking.tierId);
        const event = await repo.getEvent(tier.eventId);
        refund = calculateRefund({
          amountCents: booking.amountCents, startsAt: event.startsAt, now: clock.now(),
        });
      }

      // Compare-and-set: only one of two simultaneous cancels gets true.
      const changed = await repo.updateBookingStatus(reference, booking.status, 'cancelled');
      if (!changed) throw new DomainError('INVALID_STATE', 'The booking was already changed');

      await repo.releaseSeats(booking.tierId, booking.quantity);
      await onSeatsFreed(booking.tierId);
      if (booking.status === 'paid' && refund.refundCents > 0) {
        await gateway.refund({ amountCents: refund.refundCents, reference });
      }
      return { ...(await repo.getBookingByReference(reference)), refund };
    },
  };
}
