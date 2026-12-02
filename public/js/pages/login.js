import { login, signup } from '../api.js';
import { saveSession } from '../session.js';
import { renderNav } from '../nav.js';

renderNav();
const message = document.getElementById('message');
const form = document.getElementById('auth-form');

async function submit(action) {
  message.textContent = '';
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  try {
    const result = action === 'signup'
      ? await signup({ email, password, role: document.getElementById('role').value })
      : await login({ email, password });
    saveSession({ token: result.token, user: result.user });
    location.href = result.user.role === 'organizer' ? '/organizer.html' : '/';
  } catch (err) {
    message.textContent = err.message;
  }
}

form.addEventListener('submit', (e) => { e.preventDefault(); submit('login'); });
document.getElementById('signup').addEventListener('click', () => {
  if (form.reportValidity()) submit('signup');
});
