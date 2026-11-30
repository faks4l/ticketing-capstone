import test from 'node:test';
import assert from 'node:assert/strict';
import { Router } from '../src/http/router.js';

test('matches a method and path and extracts decoded params', () => {
  const r = new Router();
  r.post('/api/events/:id/publish', () => 'pub');
  const m = r.match('POST', '/api/events/a%20b/publish');
  assert.equal(m.handler(), 'pub');
  assert.deepEqual(m.params, { id: 'a b' });
});

test('does not match a different method or path shape', () => {
  const r = new Router();
  r.get('/health', () => 'ok');
  assert.equal(r.match('POST', '/health'), null);
  assert.equal(r.match('GET', '/health/extra'), null);
  assert.equal(r.match('GET', '/other'), null);
});
