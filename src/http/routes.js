import { Router } from './router.js';

export function buildRouter() {
  const router = new Router();
  router.get('/health', () => ({ status: 'ok' }));
  return router;
}
