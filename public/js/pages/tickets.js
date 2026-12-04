import { listMyBookings, pay, cancelBooking, refundPreview, listMyWaitlist, acceptOffer, getTicket } from '../api.js';
import qrcode from '../qr.js';
import { getUser } from '../session.js';
import { renderNav } from '../nav.js';
import { el, formatPrice, formatDate, clear } from '../ui.js';

renderNav();
const box = document.getElementById('bookings');
const status = document.getElementById('status');
const message = document.getElementById('message');
let timers = [];

async function act(fn) {
  message.textContent = '';
  try {
    await fn();
  } catch (err) {
    message.textContent = err.message;
  }
  await load();
}

async function confirmCancel(b) {
  message.textContent = '';
  try {
    const preview = await refundPreview(b.reference);
    const text = preview.needsRefund
      ? `Cancel this booking? You will be refunded ${formatPrice(preview.refundCents)} (${preview.percent}%).`
      : 'Cancel this booking?';
    if (!window.confirm(text)) return;
    await act(() => cancelBooking(b.reference));
  } catch (err) {
    message.textContent = err.message;
  }
}

function bookingView(b) {
  const actions = [];
  if (b.status === 'pending') {
    actions.push(
      el('button', { type: 'button', text: 'Pay now', onClick: () => act(() => pay(b.reference, { paymentToken: 'tok_success' })) }),
      ' ',
    );
  }
  if (b.status === 'pending' || b.status === 'paid') {
    actions.push(el('button', { type: 'button', text: 'Cancel', onClick: () => confirmCancel(b) }));
  }
  const qrBox = el('div', {});
  if (b.status === 'paid') {
    getTicket(b.reference).then(({ code }) => {
      const qr = qrcode(0, 'M');
      qr.addData(code);
      qr.make();
      qrBox.append(el('img', { src: qr.createDataURL(4, 4), alt: `QR code for booking ${b.reference}`, width: 200 }));
    }).catch((err) => qrBox.append(el('p', { class: 'error', text: err.message })));
  }
  return el('article', { class: 'card' }, [
    el('h3', { text: `${b.eventTitle ?? 'Event'} · ${b.tierName ?? ''}` }),
    qrBox,
    b.startsAt ? el('p', { text: formatDate(b.startsAt) }) : '',
    el('p', { text: `${b.quantity} ticket(s) · ${formatPrice(b.amountCents)}` }),
    el('p', { text: `Reference: ${b.reference}` }),
    el('p', { text: `Status: ${b.status}` }),
    ...actions,
  ]);
}

function entryView(e) {
  const nodes = [
    el('h3', { text: `${e.eventTitle ?? 'Event'} · ${e.tierName ?? ''}` }),
    el('p', { text: `${e.quantity} seat(s)` }),
  ];
  if (e.status === 'waiting') {
    nodes.push(el('p', { text: 'Waiting in line' }));
  } else {
    const countdown = el('p', { class: 'countdown', role: 'timer' });
    const accept = el('button', { type: 'button', text: 'Accept offer', onClick: () => act(() => acceptOffer(e.id)) });
    const tick = () => {
      const left = Math.max(0, Math.ceil((Date.parse(e.offerExpiresAt) - Date.now()) / 1000));
      countdown.textContent = `Offer ends in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      if (left === 0) accept.disabled = true;
    };
    tick();
    timers.push(setInterval(tick, 1000));
    nodes.push(el('p', { class: 'success', text: 'A seat is held for you!' }), countdown, accept);
  }
  return el('article', { class: 'card' }, nodes);
}

async function load() {
  timers.forEach(clearInterval);
  timers = [];
  const user = getUser();
  if (!user || user.role !== 'attendee') {
    status.textContent = 'Log in as an attendee to see your tickets.';
    return;
  }
  status.textContent = 'Loading...';
  try {
    const [{ bookings }, { entries }] = await Promise.all([listMyBookings(), listMyWaitlist()]);
    clear(box);
    status.textContent = bookings.length === 0 && entries.length === 0 ? 'You have no bookings yet.' : '';
    if (entries.length) box.append(el('h2', { text: 'Waitlist' }), ...entries.map(entryView));
    if (bookings.length) box.append(el('h2', { text: 'Bookings' }), ...bookings.map(bookingView));
  } catch (err) {
    status.textContent = `Could not load: ${err.message}`;
  }
}

load();
