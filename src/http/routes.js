import { Router } from './router.js';

export function buildRouter({ events, bookings, auth, guards, waitlist, checkin, limit = () => {} }) {
  const router = new Router();
  const { requireUser, requireRole } = guards;

  router.get('/health', () => ({ status: 'ok' }));

  router.post('/api/auth/signup', async (ctx) => {
    limit(`signup:${ctx.ip}`);
    return { status: 201, body: await auth.signup(await ctx.readJson()) };
  });
  router.post('/api/auth/login', async (ctx) => {
    limit(`login:${ctx.ip}`);
    return auth.login(await ctx.readJson());
  });
  router.get('/api/auth/me', async (ctx) => ({ user: await requireUser(ctx) }));

  router.post('/api/events', async (ctx) => {
    const user = await requireRole(ctx, 'organizer');
    return { status: 201, body: await events.createEvent(user.id, await ctx.readJson()) };
  });
  router.post('/api/events/:id/tiers', async (ctx) => {
    const user = await requireRole(ctx, 'organizer');
    return { status: 201, body: await events.addTier(user.id, ctx.params.id, await ctx.readJson()) };
  });
  router.post('/api/events/:id/publish', async (ctx) => {
    const user = await requireRole(ctx, 'organizer');
    return events.publish(user.id, ctx.params.id);
  });
  router.post('/api/events/:id/unpublish', async (ctx) => {
    const user = await requireRole(ctx, 'organizer');
    return events.unpublish(user.id, ctx.params.id);
  });

  router.get('/api/events', async (ctx) => ({ events: await events.search(ctx.query) }));
  router.get('/api/events/:id', async (ctx) => {
    const header = ctx.headers['authorization'];
    let userId;
    if (header) userId = (await requireUser(ctx)).id;
    return events.getEvent(ctx.params.id, userId);
  });

  router.get('/api/bookings', async (ctx) => {
    const user = await requireRole(ctx, 'attendee');
    return { bookings: await bookings.listMine(user.id) };
  });
  router.post('/api/bookings', async (ctx) => {
    const user = await requireRole(ctx, 'attendee');
    return { status: 201, body: await bookings.book(user.id, await ctx.readJson()) };
  });
  router.get('/api/bookings/:reference', async (ctx) => {
    const user = await requireRole(ctx, 'attendee');
    return bookings.get(user.id, ctx.params.reference);
  });
  router.post('/api/bookings/:reference/pay', async (ctx) => {
    const user = await requireRole(ctx, 'attendee');
    return bookings.pay(user.id, ctx.params.reference, await ctx.readJson());
  });
  router.get('/api/bookings/:reference/refund', async (ctx) => {
    const user = await requireRole(ctx, 'attendee');
    return bookings.refundPreview(user.id, ctx.params.reference);
  });
  router.post('/api/bookings/:reference/cancel', async (ctx) => {
    const user = await requireRole(ctx, 'attendee');
    return bookings.cancel(user.id, ctx.params.reference);
  });

  router.get('/api/waitlist', async (ctx) => {
    const user = await requireRole(ctx, 'attendee');
    return { entries: await waitlist.listMine(user.id) };
  });
  router.post('/api/waitlist', async (ctx) => {
    const user = await requireRole(ctx, 'attendee');
    return { status: 201, body: await waitlist.join(user.id, await ctx.readJson()) };
  });
  router.post('/api/waitlist/:id/accept', async (ctx) => {
    const user = await requireRole(ctx, 'attendee');
    return { status: 201, body: await waitlist.accept(user.id, ctx.params.id) };
  });

  router.get('/api/bookings/:reference/ticket', async (ctx) => {
    const user = await requireRole(ctx, 'attendee');
    return checkin.ticketFor(user.id, ctx.params.reference);
  });
  router.post('/api/checkin', async (ctx) => {
    await requireRole(ctx, 'staff');
    limit(`checkin:${ctx.ip}`);
    return checkin.checkIn(await ctx.readJson());
  });

  return router;
}
