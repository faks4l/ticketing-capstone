import { DomainError } from './errors.js';

export function requireString(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new DomainError('VALIDATION', `${field} is required`);
  }
  return value.trim();
}

export function optionalString(value, field) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') {
    throw new DomainError('VALIDATION', `${field} must be text`);
  }
  return value.trim();
}

export function requireInteger(value, field, { min = -Infinity, max = Infinity } = {}) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new DomainError('VALIDATION', `${field} must be a whole number from ${min} to ${max}`);
  }
  return value;
}

export function requireDate(value, field) {
  const time = typeof value === 'string' ? Date.parse(value) : NaN;
  if (Number.isNaN(time)) {
    throw new DomainError('VALIDATION', `${field} must be a real date`);
  }
  return new Date(time).toISOString();
}
