import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/http/app.js';
import { buildRouter } from '../src/http/routes.js';
import { loadConfig } from '../src/config.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
let server;
let base;

before(async () => {
  server = createApp({ router: buildRouter({ events: {}, bookings: {}, auth: {}, guards: { requireUser() {}, requireRole() {} } }), publicDir });
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

test('GET /health returns {"status":"ok"} with status 200', async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('an unknown API route gives the JSON error shape', async () => {
  const res = await fetch(`${base}/api/nothing`);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: { code: 'NOT_FOUND', message: 'No such API route' } });
});

test('serves the public index page', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Event Ticketing/);
});

test('does not serve files outside public', async () => {
  const res = await fetch(`${base}/..%2fpackage.json`);
  assert.equal(res.status, 404);
  const text = await res.text();
  assert.ok(!text.includes('ticketing-capstone'));
});

test('config reads PORT and defaults to 3000', () => {
  assert.equal(loadConfig({}).port, 3000);
  assert.equal(loadConfig({ PORT: '4000' }).port, 4000);
  assert.throws(() => loadConfig({ PORT: 'abc' }));
});
