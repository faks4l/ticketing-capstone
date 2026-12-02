import { getEvent, createBooking, pay, joinWaitlist } from '../api.js';
import { el, formatPrice, formatDate, clear } from '../ui.js';
import { getUser } from '../session.js';
import { renderNav } from '../nav.js';
renderNav();

const eventBox = document.getElementById('event');
const checkoutBox = document.getElementById('checkout');
const status = document.getElementById('status');
const eventId = new URLSearchParams(location.search).get('id');

let timer = null;
let currentEvent = null;
const HOLD_MS = 5 * 60 * 1000;

function tierView(tier) {
  const soldOut = tier.seatsLeft <= 0;
  const user = getUser();
  const canBook = user && user.role === 'attendee';
  const max = Math.min(10, tier.seatsLeft);
  const qtyId = `qty-${tier.id}`;
  const msg = el('p', { class: 'error', role: 'alert' });

  const qty = el('input', { id: qtyId, type: 'number', min: 1, max, value: 1, disabled: soldOut });
  const button = el('button', {
    type: 'button',
    disabled: soldOut || !canBook,
    text: soldOut ? 'Sold out' : 'Book tickets',
    onClick: async () => {
      msg.textContent = '';
      const quantity = Number(qty.value);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > max) {
        msg.textContent = `Choose a whole number from 1 to ${max}.`;
        return;
      }
      try {
        const booking = await createBooking({ tierId: tier.id, quantity });
        startCheckout({ ...booking, tierName: tier.name, eventTitle: currentEvent.title, holdUntil: Date.now() + HOLD_MS });
      } catch (err) {
        msg.textContent = err.message;
      }
    },
  });

  return el('div', { class: 'tier' }, [
    el('h3', { text: `${tier.name} · ${formatPrice(tier.priceCents)}` }),
    soldOut
      ? el('div', {}, [
          el('p', { class: 'sold-out', text: 'Sold out' }),
          canBook ? el('button', {
            type: 'button',
            text: 'Join waitlist',
            onClick: async () => {
              msg.className = 'error';
              msg.textContent = '';
              try {
                await joinWaitlist({ tierId: tier.id, quantity: 1 });
                msg.className = 'success';
                msg.textContent = 'You are on the waitlist. Check My tickets for offers.';
              } catch (err) {
                msg.textContent = err.message;
              }
            },
          }) : '',
        ])
      : el('p', { text: `${tier.seatsLeft} seats left` }),
    el('label', { for: qtyId, text: 'Quantity ' }),
    qty,
    ' ',
    button,
    !user ? el('p', {}, [el('a', { href: '/login.html', text: 'Log in as an attendee to book' })]) : '',
    user && !canBook ? el('p', { text: 'Only attendee accounts can book.' }) : '',
    msg,
  ]);
}

function startCheckout(booking) {
  clear(checkoutBox);
  checkoutBox.hidden = false;
  clearInterval(timer);

  const countdown = el('p', { class: 'countdown', role: 'timer' });
  const msg = el('p', { role: 'alert' });
  const payButton = el('button', { type: 'button', text: 'Pay now' });
  const tokenId = 'card-choice';
  const card = el('select', { id: tokenId }, [
    el('option', { value: 'tok_success', text: 'Test card that works' }),
    el('option', { value: 'tok_declined', text: 'Test card that is declined' }),
  ]);

  function tick() {
    const left = Math.max(0, Math.ceil((booking.holdUntil - Date.now()) / 1000));
    countdown.textContent = `Seats held for ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    if (left === 0) {
      clearInterval(timer);
      payButton.disabled = true;
      msg.className = 'error';
      msg.textContent = 'Your hold has expired. Please book again.';
    }
  }

  payButton.addEventListener('click', async () => {
    msg.textContent = '';
    payButton.disabled = true;
    try {
      const paid = await pay(booking.reference, { paymentToken: card.value });
      clearInterval(timer);
      clear(checkoutBox);
      checkoutBox.append(
        el('h2', { text: 'Payment received' }),
        el('p', { class: 'success', text: `Your reference is ${paid.reference}` }),
      );
    } catch (err) {
      msg.className = 'error';
      msg.textContent = err.message + ' You can try again.';
      payButton.disabled = false;
    }
  });

  checkoutBox.append(
    el('h2', { text: 'Checkout' }),
    el('p', { text: `${booking.quantity} × ${booking.tierName} for ${booking.eventTitle}` }),
    el('p', { text: `Total: ${formatPrice(booking.amountCents)}` }),
    countdown,
    el('label', { for: tokenId, text: 'Card ' }),
    card,
    ' ',
    payButton,
    msg,
  );
  tick();
  timer = setInterval(tick, 1000);
}

async function load() {
  if (!eventId) {
    status.textContent = 'No event chosen.';
    return;
  }
  status.textContent = 'Loading event...';
  try {
    const event = await getEvent(eventId);
    currentEvent = event;
    status.textContent = '';
    clear(eventBox);
    eventBox.append(
      el('h2', { text: event.title }),
      el('p', { text: `${event.city} · ${event.venue}` }),
      el('p', { text: formatDate(event.startsAt) }),
      ...event.tiers.map(tierView),
    );
  } catch (err) {
    status.textContent = `Could not load event: ${err.message}`;
  }
}

load();
