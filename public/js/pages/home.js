import { listEvents } from '../api.js';
import { el, formatPrice, formatDate, clear } from '../ui.js';
import { renderNav } from '../nav.js';
renderNav();

const list = document.getElementById('events');
const status = document.getElementById('status');
const inputs = {
  q: document.getElementById('q'),
  city: document.getElementById('city'),
  max: document.getElementById('max'),
  sort: document.getElementById('sort'),
};

async function load() {
  status.textContent = 'Loading events...';
  const maxNaira = inputs.max.value.trim();
  try {
    const { events } = await listEvents({
      q: inputs.q.value.trim(),
      city: inputs.city.value.trim(),
      maxPriceCents: maxNaira === '' ? undefined : Math.round(Number(maxNaira) * 100),
      sort: inputs.sort.value,
    });
    clear(list);
    status.textContent = events.length === 0 ? 'No events match.' : '';
    for (const e of events) {
      list.append(el('article', { class: 'card' }, [
        el('h2', {}, [el('a', { href: `/event.html?id=${encodeURIComponent(e.id)}`, text: e.title })]),
        el('p', { text: `${e.city} · ${e.venue}` }),
        el('p', { text: formatDate(e.startsAt) }),
        el('p', { text: `From ${formatPrice(e.cheapestPriceCents)} · ${e.seatsLeft} seats left` }),
      ]));
    }
  } catch (err) {
    clear(list);
    status.textContent = `Could not load events: ${err.message}`;
  }
}

for (const input of Object.values(inputs)) {
  input.addEventListener('input', load);
}
load();
