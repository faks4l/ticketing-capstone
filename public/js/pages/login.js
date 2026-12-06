import { login, signup } from '../api.js';
import { saveSession } from '../session.js';
import { renderNav } from '../nav.js';

renderNav();

const tabLogin = document.getElementById('tab-login');
const tabSignup = document.getElementById('tab-signup');
const title = document.getElementById('auth-title');
const sub = document.getElementById('auth-sub');
const form = document.getElementById('auth-form');
const email = document.getElementById('email');
const password = document.getElementById('password');
const roleField = document.getElementById('role-field');
const submit = document.getElementById('submit');
const message = document.getElementById('message');
let mode = 'login';

function setMode(next) {
  mode = next;
  const isSignup = next === 'signup';
  tabLogin.setAttribute('aria-selected', String(!isSignup));
  tabSignup.setAttribute('aria-selected', String(isSignup));
  roleField.hidden = !isSignup;
  title.textContent = isSignup ? 'Create your account' : 'Welcome back';
  sub.textContent = isSignup ? 'It takes less than a minute.' : 'Log in to see your tickets.';
  submit.textContent = isSignup ? 'Create account' : 'Log in';
  password.autocomplete = isSignup ? 'new-password' : 'current-password';
  message.textContent = '';
}

tabLogin.addEventListener('click', () => setMode('login'));
tabSignup.addEventListener('click', () => setMode('signup'));
document.getElementById('show-password').addEventListener('change', (e) => {
  password.type = e.target.checked ? 'text' : 'password';
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  message.textContent = '';
  submit.disabled = true;
  const original = submit.textContent;
  submit.textContent = 'Please wait...';
  try {
    const credentials = { email: email.value.trim(), password: password.value };
    const result = mode === 'signup'
      ? await signup({ ...credentials, role: document.getElementById('role').value })
      : await login(credentials);
    saveSession({ token: result.token, user: result.user });
    const role = result.user.role;
    location.href = role === 'organizer' ? '/organizer.html' : role === 'staff' ? '/checkin.html' : '/';
  } catch (err) {
    message.textContent = err.message;
    submit.disabled = false;
    submit.textContent = original;
  }
});

if (location.hash === '#signup') setMode('signup');
