import { DomainError } from './errors.js';

export const TRANSITIONS = {
  pending: ['paid', 'cancelled'],
  paid: ['checked_in', 'refunded', 'cancelled'],
  cancelled: [],
  refunded: [],
  checked_in: [],
};

export function canTransition(from, to) {
  return Object.hasOwn(TRANSITIONS, from) && TRANSITIONS[from].includes(to);
}

export function assertTransition(from, to) {
  if (!Object.hasOwn(TRANSITIONS, from)) {
    throw new DomainError('INVALID_STATE', `Unknown booking state: ${from}`);
  }
  if (!canTransition(from, to)) {
    throw new DomainError('INVALID_TRANSITION', `A ${from} booking cannot become ${to}`);
  }
}
