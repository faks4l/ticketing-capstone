import { Router } from './router.js';

export function buildRouter({ events, bookings }) {
  const router = new Router();
  const who = (ctx) => ctx.headers['x-user-id'];

  router.get('/health', () => ({ status: 'ok' }));

  router.post('/api/events', async (ctx) => ({
    status: 201,
    body: await events.createEvent(who(ctx), await ctx.readJson()),
  }));

  router.post('/api/events/:id/tiers', async (ctx) => ({
    status: 201,
    body: await events.addTier(who(ctx), ctx.params.id, await ctx.readJson()),
  }));

  router.post('/api/events/:id/publish', (ctx) => events.publish(who(ctx), ctx.params.id));
  router.post('/api/events/:id/unpublish', (ctx) => events.unpublish(who(ctx), ctx.params.id));

  router.get('/api/events', async (ctx) => ({ events: await events.search(ctx.query) }));
  router.get('/api/events/:id', (ctx) => events.getEvent(ctx.params.id, who(ctx)));

  router.post('/api/bookings', async (ctx) => ({
    status: 201,
    body: await bookings.book(who(ctx), await ctx.readJson()),
  }));
  router.get('/api/bookings/:reference', (ctx) => bookings.get(who(ctx), ctx.params.reference));
  router.post('/api/bookings/:reference/pay', async (ctx) =>
    bookings.pay(who(ctx), ctx.params.reference, await ctx.readJson()));
  router.post('/api/bookings/:reference/cancel', (ctx) => bookings.cancel(who(ctx), ctx.params.reference));

  return router;
}
