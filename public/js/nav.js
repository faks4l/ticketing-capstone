import { el, clear } from './ui.js';
import { getUser, clearSession } from './session.js';

export function renderNav() {
  const header = document.querySelector('.site-header');
  if (!header) return;
  clear(header);
  const user = getUser();
  const links = [el('a', { href: '/', text: 'Events' })];
  if (user?.role === 'attendee') links.push(el('a', { href: '/tickets.html', text: 'My tickets' }));
  if (user?.role === 'organizer') links.push(el('a', { href: '/organizer.html', text: 'Organizer' }));
  if (user?.role === 'staff') links.push(el('a', { href: '/checkin.html', text: 'Check-in' }));
  if (user) {
    links.push(el('span', { text: `${user.email} (${user.role})` }));
    links.push(el('button', {
      type: 'button',
      text: 'Log out',
      onClick: () => { clearSession(); location.href = '/'; },
    }));
  } else {
    links.push(el('a', { href: '/login.html', text: 'Log in' }));
  }
  header.append(el('h1', {}, [el('a', { href: '/', text: 'Event Ticketing' })]), el('nav', { class: 'nav' }, links));
}
