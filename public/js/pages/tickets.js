import { listMyBookings, pay, cancelBooking } from '../api.js';
import { getUser } from '../session.js';
import { renderNav } from '../nav.js';
import { el, formatPrice, formatDate, clear } from '../ui.js';

renderNav();
const box = document.getElementById('bookings');
const status = document.getElementById('status');
const message = document.getElementById('message');

async function act(fn) {
  message.textContent = '';
  try {
    await fn();
  } catch (err) {
    message.textContent = err.message;
  }
  await load();
}

function bookingView(b) {
  const actions = [];
  if (b.status === 'pending') {
    actions.push(
      el('button', { type: 'button', text: 'Pay now', onClick: () => act(() => pay(b.reference, { paymentToken: 'tok_success' })) }),
      ' ',
      el('button', { type: 'button', text: 'Cancel', onClick: () => act(() => cancelBooking(b.reference)) }),
    );
  }
  return el('article', { class: 'card' }, [
    el('h3', { text: `${b.eventTitle ?? 'Event'} · ${b.tierName ?? ''}` }),
    b.startsAt ? el('p', { text: formatDate(b.startsAt) }) : '',
    el('p', { text: `${b.quantity} ticket(s) · ${formatPrice(b.amountCents)}` }),
    el('p', { text: `Reference: ${b.reference}` }),
    el('p', { text: `Status: ${b.status}` }),
    ...actions,
  ]);
}

async function load() {
  const user = getUser();
  if (!user || user.role !== 'attendee') {
    status.textContent = 'Log in as an attendee to see your tickets.';
    return;
  }
  status.textContent = 'Loading...';
  try {
    const { bookings } = await listMyBookings();
    clear(box);
    status.textContent = bookings.length === 0 ? 'You have no bookings yet.' : '';
    for (const b of bookings) box.append(bookingView(b));
  } catch (err) {
    status.textContent = `Could not load bookings: ${err.message}`;
  }
}

load();
