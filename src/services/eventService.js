import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';
import { requireString, optionalString, requireInteger, requireDate } from '../domain/validation.js';
import { searchEvents } from '../domain/eventSearch.js';

function requireUser(userId) {
  if (!userId) throw new DomainError('UNAUTHENTICATED', 'Please say who you are');
  return userId;
}

function withSeatsLeft(tier) {
  return { ...tier, seatsLeft: tier.capacity - tier.sold };
}

function summarise(event, tiers) {
  return {
    id: event.id,
    title: event.title,
    city: event.city,
    venue: event.venue,
    startsAt: event.startsAt,
    cheapestPriceCents: tiers.length ? Math.min(...tiers.map((t) => t.priceCents)) : null,
    seatsLeft: tiers.reduce((sum, t) => sum + (t.capacity - t.sold), 0),
  };
}

export function createEventService(repo) {
  async function ownEvent(userId, eventId) {
    requireUser(userId);
    const event = await repo.getEvent(eventId);
    if (!event) throw new DomainError('NOT_FOUND', 'Event not found');
    if (event.organizerId !== userId) {
      throw new DomainError('FORBIDDEN', 'This is not your event');
    }
    return event;
  }

  return {
    async createEvent(userId, input = {}) {
      requireUser(userId);
      const event = {
        id: newId(),
        organizerId: userId,
        title: requireString(input.title, 'title'),
        city: requireString(input.city, 'city'),
        venue: optionalString(input.venue, 'venue'),
        startsAt: requireDate(input.startsAt, 'startsAt'),
        status: 'draft',
      };
      return repo.saveEvent(event);
    },

    async addTier(userId, eventId, input = {}) {
      await ownEvent(userId, eventId);
      const tier = {
        id: newId(),
        eventId,
        name: requireString(input.name, 'name'),
        priceCents: requireInteger(input.priceCents, 'priceCents', { min: 0 }),
        capacity: requireInteger(input.capacity, 'capacity', { min: 1 }),
        sold: 0,
      };
      return withSeatsLeft(await repo.saveTier(tier));
    },

    async publish(userId, eventId) {
      const event = await ownEvent(userId, eventId);
      const tiers = await repo.listTiersForEvent(eventId);
      if (tiers.length === 0) {
        throw new DomainError('INVALID_STATE', 'Add at least one ticket tier before publishing');
      }
      return repo.saveEvent({ ...event, status: 'published' });
    },

    async unpublish(userId, eventId) {
      const event = await ownEvent(userId, eventId);
      return repo.saveEvent({ ...event, status: 'draft' });
    },

    // A draft is only visible to the organizer who made it.
    async getEvent(eventId, userId) {
      const event = await repo.getEvent(eventId);
      if (!event || (event.status !== 'published' && event.organizerId !== userId)) {
        throw new DomainError('NOT_FOUND', 'Event not found');
      }
      const tiers = await repo.listTiersForEvent(eventId);
      return { ...event, tiers: tiers.map(withSeatsLeft) };
    },

    async search(query = {}) {
      const { sort, maxPriceCents, onlyAvailable, ...rest } = query;
      const criteria = { ...rest };
      if (maxPriceCents !== undefined) criteria.maxPriceCents = Number(maxPriceCents);
      if (onlyAvailable === 'true' || onlyAvailable === true) criteria.onlyAvailable = true;

      const summaries = [];
      for (const event of await repo.listEvents()) {
        if (event.status !== 'published') continue;
        summaries.push(summarise(event, await repo.listTiersForEvent(event.id)));
      }
      return searchEvents(summaries, criteria, sort ?? 'date');
    },
  };
}
