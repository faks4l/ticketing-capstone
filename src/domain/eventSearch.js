import { DomainError } from './errors.js';
import { mergeSort } from './sorting.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function parseDate(value, field, { endOfDay = false } = {}) {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    throw new DomainError('VALIDATION', `${field} must be a real date`);
  }
  const time = Date.parse(value);
  if (endOfDay && DATE_ONLY.test(value)) return time + 24 * 60 * 60 * 1000 - 1;
  return time;
}

function parseMaxPrice(value) {
  if (!Number.isInteger(value) || value < 0) {
    throw new DomainError('VALIDATION', 'maxPriceCents must be a whole number');
  }
  return value;
}

export function filterEvents(summaries, criteria = {}) {
  const { q, city, from, to, maxPriceCents, onlyAvailable } = criteria;

  const text = q ? String(q).toLowerCase() : null;
  const cityName = city ? String(city).toLowerCase() : null;
  const fromTime = from !== undefined ? parseDate(from, 'from') : null;
  const toTime = to !== undefined ? parseDate(to, 'to', { endOfDay: true }) : null;
  const maxPrice = maxPriceCents !== undefined ? parseMaxPrice(maxPriceCents) : null;

  return summaries.filter((e) => {
    if (text && !(e.title.toLowerCase().includes(text) || e.venue.toLowerCase().includes(text))) return false;
    if (cityName && e.city.toLowerCase() !== cityName) return false;

    const start = Date.parse(e.startsAt);
    if (fromTime !== null && start < fromTime) return false;
    if (toTime !== null && start > toTime) return false;

    if (maxPrice !== null) {
      if (e.cheapestPriceCents === null || e.cheapestPriceCents > maxPrice) return false;
    }
    if (onlyAvailable && e.seatsLeft <= 0) return false;
    return true;
  });
}

function byTitleThenId(a, b) {
  if (a.title !== b.title) return a.title < b.title ? -1 : 1;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return 0;
}

const COMPARATORS = {
  date: (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || byTitleThenId(a, b),
  price: (a, b) => {
    const pa = a.cheapestPriceCents ?? Infinity;
    const pb = b.cheapestPriceCents ?? Infinity;
    if (pa !== pb) return pa < pb ? -1 : 1;
    return byTitleThenId(a, b);
  },
  availability: (a, b) => b.seatsLeft - a.seatsLeft || byTitleThenId(a, b),
};

export function sortEvents(summaries, sortBy = 'date') {
  const compare = COMPARATORS[sortBy];
  if (!compare) throw new DomainError('VALIDATION', `Unknown sort option: ${sortBy}`);
  return mergeSort(summaries, compare);
}

export function searchEvents(summaries, criteria = {}, sortBy = 'date') {
  return sortEvents(filterEvents(summaries, criteria), sortBy);
}
