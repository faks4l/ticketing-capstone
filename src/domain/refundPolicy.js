import { DomainError } from './errors.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export function calculateRefund({ amountCents, startsAt, now }) {
  if (!Number.isInteger(amountCents) || amountCents < 0) {
    throw new DomainError('VALIDATION', 'amountCents must be a whole number');
  }
  const start = Date.parse(startsAt);
  if (Number.isNaN(start) || !Number.isFinite(now)) {
    throw new DomainError('VALIDATION', 'startsAt and now must be real times');
  }
  const untilStart = start - now;
  if (untilStart <= 0) {
    throw new DomainError('EVENT_STARTED', 'The event has already started');
  }

  let percent = 0;
  if (untilStart >= 7 * DAY_MS) percent = 100;
  else if (untilStart >= 2 * DAY_MS) percent = 50;

  return { percent, refundCents: Math.floor((amountCents * percent) / 100) };
}
