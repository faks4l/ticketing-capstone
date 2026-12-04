import { DomainError } from '../domain/errors.js';
import { systemClock } from '../lib/clock.js';
import { signTicket, verifyTicket } from '../lib/ticketToken.js';

export function createCheckinService(repo, { ticketSecret, clock = systemClock }) {
  if (!ticketSecret) throw new Error('A ticket secret is required');

  return {
    // The code for the QR image. Only the owner of a paid booking gets one.
    async ticketFor(userId, reference) {
      const booking = await repo.getBookingByReference(reference);
      if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
      if (booking.userId !== userId) throw new DomainError('FORBIDDEN', 'This is not your booking');
      if (booking.status !== 'paid') {
        throw new DomainError('INVALID_STATE', 'Only a paid booking has a ticket');
      }
      return { code: signTicket(reference, ticketSecret, { now: clock.now }) };
    },

    async checkIn(input = {}) {
      const reference = verifyTicket(input.code, ticketSecret);
      const booking = reference ? await repo.getBookingByReference(reference) : null;
      if (!booking) throw new DomainError('INVALID_TICKET', 'This code is not a valid ticket');

      const tier = await repo.getTier(booking.tierId);
      if (input.eventId && tier.eventId !== input.eventId) {
        throw new DomainError('WRONG_EVENT', 'This ticket is for a different event');
      }
      if (booking.status === 'checked_in') {
        throw new DomainError('ALREADY_CHECKED_IN', `Already used at ${booking.checkedInAt}`);
      }
      if (booking.status !== 'paid') {
        throw new DomainError('TICKET_NOT_VALID', `A ${booking.status} booking cannot be admitted`);
      }

      const when = new Date(clock.now()).toISOString();
      // Atomic: if two staff scan together, only one of them gets true.
      if (!(await repo.checkInBooking(reference, when))) {
        const latest = await repo.getBookingByReference(reference);
        if (latest?.status === 'checked_in') {
          throw new DomainError('ALREADY_CHECKED_IN', `Already used at ${latest.checkedInAt}`);
        }
        throw new DomainError('TICKET_NOT_VALID', 'This ticket cannot be admitted');
      }
      const event = await repo.getEvent(tier.eventId);
      return { reference, checkedInAt: when, quantity: booking.quantity, eventTitle: event?.title, tierName: tier.name };
    },
  };
}
