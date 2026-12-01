import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { createApp } from './http/app.js';
import { buildRouter } from './http/routes.js';
import { openDatabase } from './db/connection.js';
import { SqliteRepository } from './repositories/sqlite.js';
import { MockPaymentGateway } from './lib/mockPaymentGateway.js';
import { createEventService } from './services/eventService.js';
import { createBookingService } from './services/bookingService.js';

const { port } = loadConfig();
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

const repo = new SqliteRepository(openDatabase());
const events = createEventService(repo);
const bookings = createBookingService(repo, new MockPaymentGateway());

const server = createApp({ router: buildRouter({ events, bookings }), publicDir });
server.listen(port, () => {
  console.log(`Server running at http://localhost:${port}`);
});
