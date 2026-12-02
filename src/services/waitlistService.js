import { DomainError } from '../domain/errors.js';
import { newId, newReference } from '../domain/ids.js';
import { requireString, requireInteger } from '../domain/validation.js';
import { systemClock } from '../lib/clock.js';

export function createWaitlistService(repo, { clock = systemClock, offerMs = 10 * 60 * 1000 } = {}) {
  function requireUser(userId) {
    if (!userId) throw new DomainError('UNAUTHENTICATED', 'Please log in');
    return userId;
  }

  // Offer freed seats to people in line, strictly in order, and really hold the seats.
  async function offerNext(tierId) {
    let offered = 0;
    for (const entry of await repo.listWaitlist(tierId)) {
      if (entry.status !== 'waiting') continue;
      if (!(await repo.reserveSeats(tierId, entry.quantity))) break; // not enough room: the line waits
      const deadline = new Date(clock.now() + offerMs).toISOString();
      if (await repo.updateWaitlistEntry(entry.id, 'waiting', 'offered', deadline)) {
        offered++;
      } else {
        await repo.releaseSeats(tierId, entry.quantity);
      }
    }
    return offered;
  }

  async function expireEntry(entry) {
    if (!(await repo.updateWaitlistEntry(entry.id, 'offered', 'expired'))) return false;
    await repo.releaseSeats(entry.tierId, entry.quantity);
    await offerNext(entry.tierId);
    return true;
  }

  return {
    offerNext,

    async join(userId, input = {}) {
      requireUser(userId);
      const tierId = requireString(input.tierId, 'tierId');
      const quantity = requireInteger(input.quantity, 'quantity', { min: 1, max: 10 });
      const tier = await repo.getTier(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      if (tier.capacity - tier.sold > 0) {
        throw new DomainError('NOT_SOLD_OUT', 'This tier still has seats, so book them instead');
      }
      const line = await repo.listWaitlist(tierId);
      if (line.some((e) => e.userId === userId)) {
        throw new DomainError('ALREADY_ON_WAITLIST', 'You are already on this waitlist');
      }
      return repo.addWaitlistEntry({
        id: newId(), tierId, userId, quantity, status: 'waiting',
        offerExpiresAt: null, createdAt: new Date(clock.now()).toISOString(),
      });
    },

    async accept(userId, entryId) {
      requireUser(userId);
      const entry = await repo.getWaitlistEntry(entryId);
      if (!entry) throw new DomainError('NOT_FOUND', 'Offer not found');
      if (entry.userId !== userId) throw new DomainError('FORBIDDEN', 'This is not your offer');
      if (entry.status !== 'offered') throw new DomainError('INVALID_STATE', `This offer is ${entry.status}`);

      if (entry.offerExpiresAt <= new Date(clock.now()).toISOString()) {
        await expireEntry(entry);
        throw new DomainError('OFFER_EXPIRED', 'This offer has expired');
      }
      if (!(await repo.updateWaitlistEntry(entry.id, 'offered', 'accepted'))) {
        throw new DomainError('INVALID_STATE', 'This offer was already changed');
      }
      // The seats are already held for this person, so we only write the booking.
      const tier = await repo.getTier(entry.tierId);
      return repo.saveBooking({
        id: newId(), reference: newReference(), userId, tierId: entry.tierId,
        quantity: entry.quantity, amountCents: tier.priceCents * entry.quantity,
        status: 'pending', createdAt: new Date(clock.now()).toISOString(),
      });
    },

    async listMine(userId) {
      requireUser(userId);
      const result = [];
      for (const entry of await repo.listWaitlistForUser(userId)) {
        const tier = await repo.getTier(entry.tierId);
        const event = tier ? await repo.getEvent(tier.eventId) : null;
        result.push({ ...entry, tierName: tier?.name, eventTitle: event?.title });
      }
      return result;
    },

    // Called by the maintenance job: expire late offers and pass the seats on.
    async expireOffers() {
      const now = new Date(clock.now()).toISOString();
      let count = 0;
      for (const entry of await repo.listExpiredOffers(now)) {
        if (await expireEntry(entry)) count++;
      }
      return count;
    },
  };
}
