import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { loadConfig } from './config.js';
import { createApp } from './http/app.js';
import { buildRouter } from './http/routes.js';
import { createGuards } from './http/guards.js';
import { openDatabase } from './db/connection.js';
import { SqliteRepository } from './repositories/sqlite.js';
import { MockPaymentGateway } from './lib/mockPaymentGateway.js';
import { createEventService } from './services/eventService.js';
import { createBookingService } from './services/bookingService.js';
import { createAuthService } from './services/authService.js';
import { createWaitlistService } from './services/waitlistService.js';
import { runMaintenance } from './jobs/maintenance.js';

const { port } = loadConfig();
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

let secret = process.env.TOKEN_SECRET;
if (!secret) {
  secret = randomBytes(32).toString('hex');
  console.warn('TOKEN_SECRET is not set. Using a random one, so logins end when the server restarts.');
}

const repo = new SqliteRepository(openDatabase());
const auth = createAuthService(repo, { secret });
const events = createEventService(repo);
const waitlist = createWaitlistService(repo);
const bookings = createBookingService(repo, new MockPaymentGateway(), { onSeatsFreed: waitlist.offerNext });
const guards = createGuards(auth);

const server = createApp({ router: buildRouter({ events, bookings, auth, guards, waitlist }), publicDir });
setInterval(() => {
  runMaintenance(repo, waitlist).catch((err) => console.error('maintenance failed', err));
}, 30_000).unref();

server.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
