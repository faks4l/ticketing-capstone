import { getToken } from './session.js';

async function request(method, url, body) {
  const headers = {};
  const token = getToken();
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';

  let res;
  try {
    res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    const err = new Error('Could not reach the server');
    err.code = 'NETWORK';
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error?.message ?? 'Something went wrong');
    err.code = data.error?.code ?? 'UNKNOWN';
    throw err;
  }
  return data;
}

function query(params) {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') q.set(key, value);
  }
  const text = q.toString();
  return text ? `?${text}` : '';
}

export const signup = (input) => request('POST', '/api/auth/signup', input);
export const login = (input) => request('POST', '/api/auth/login', input);
export const me = () => request('GET', '/api/auth/me');

export const listEvents = (params = {}) => request('GET', `/api/events${query(params)}`);
export const getEvent = (id) => request('GET', `/api/events/${encodeURIComponent(id)}`);

export const createEvent = (input) => request('POST', '/api/events', input);
export const addTier = (eventId, input) => request('POST', `/api/events/${encodeURIComponent(eventId)}/tiers`, input);
export const publishEvent = (eventId) => request('POST', `/api/events/${encodeURIComponent(eventId)}/publish`);
export const unpublishEvent = (eventId) => request('POST', `/api/events/${encodeURIComponent(eventId)}/unpublish`);

export const createBooking = (input) => request('POST', '/api/bookings', input);
export const listMyBookings = () => request('GET', '/api/bookings');
export const pay = (reference, input) => request('POST', `/api/bookings/${encodeURIComponent(reference)}/pay`, input);
export const cancelBooking = (reference) => request('POST', `/api/bookings/${encodeURIComponent(reference)}/cancel`);

export const refundPreview = (reference) => request('GET', `/api/bookings/${encodeURIComponent(reference)}/refund`);
export const joinWaitlist = (input) => request('POST', '/api/waitlist', input);
export const listMyWaitlist = () => request('GET', '/api/waitlist');
export const acceptOffer = (id) => request('POST', `/api/waitlist/${encodeURIComponent(id)}/accept`);

export const getTicket = (reference) => request('GET', `/api/bookings/${encodeURIComponent(reference)}/ticket`);
export const checkIn = (input) => request('POST', '/api/checkin', input);

