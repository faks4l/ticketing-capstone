import { createEvent, addTier, publishEvent } from '../api.js';
import { getUser } from '../session.js';
import { renderNav } from '../nav.js';
import { el, formatPrice } from '../ui.js';

renderNav();
const message = document.getElementById('message');
const manage = document.getElementById('manage');
const tiers = document.getElementById('tiers');
const published = document.getElementById('published');
let current = null;

const user = getUser();
if (!user || user.role !== 'organizer') {
  message.textContent = 'Log in as an organizer to use this page.';
  document.getElementById('event-form').hidden = true;
}

async function run(fn) {
  message.textContent = '';
  try {
    await fn();
  } catch (err) {
    message.textContent = err.message;
  }
}

document.getElementById('event-form').addEventListener('submit', (e) => {
  e.preventDefault();
  run(async () => {
    current = await createEvent({
      title: document.getElementById('title').value,
      city: document.getElementById('city').value,
      venue: document.getElementById('venue').value,
      startsAt: new Date(document.getElementById('starts').value).toISOString(),
    });
    document.getElementById('manage-title').textContent = `Add tiers to "${current.title}" (draft)`;
    tiers.replaceChildren();
    published.textContent = '';
    manage.hidden = false;
  });
});

document.getElementById('tier-form').addEventListener('submit', (e) => {
  e.preventDefault();
  run(async () => {
    const tier = await addTier(current.id, {
      name: document.getElementById('tier-name').value,
      priceCents: Math.round(Number(document.getElementById('tier-price').value) * 100),
      capacity: Number(document.getElementById('tier-capacity').value),
    });
    tiers.append(el('li', { text: `${tier.name}: ${formatPrice(tier.priceCents)}, ${tier.capacity} seats` }));
    e.target.reset();
  });
});

document.getElementById('publish').addEventListener('click', () => {
  run(async () => {
    await publishEvent(current.id);
    published.textContent = 'Published. It is now on the public list.';
  });
});
