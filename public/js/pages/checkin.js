import { checkIn } from '../api.js';
import { getUser } from '../session.js';
import { renderNav } from '../nav.js';
import { formatDate } from '../ui.js';

renderNav();
const result = document.getElementById('result');
const form = document.getElementById('scan-form');
const user = getUser();

if (!user || user.role !== 'staff') {
  result.className = 'error';
  result.textContent = 'Log in as a staff account to use this page.';
  form.hidden = true;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const codeInput = document.getElementById('code');
  const eventId = document.getElementById('event-id').value.trim();
  try {
    const res = await checkIn({ code: codeInput.value.trim(), ...(eventId ? { eventId } : {}) });
    result.className = 'success';
    result.textContent = `Admitted: ${res.quantity} ticket(s) for ${res.eventTitle} (${res.tierName}) at ${formatDate(res.checkedInAt)}`;
  } catch (err) {
    result.className = 'error';
    result.textContent = `Rejected: ${err.message}`;
  }
  codeInput.value = '';
  codeInput.focus();
});
