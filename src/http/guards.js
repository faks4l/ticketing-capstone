import { DomainError } from '../domain/errors.js';

export function createGuards(auth) {
  async function requireUser(ctx) {
    const header = ctx.headers['authorization'] ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new DomainError('UNAUTHENTICATED', 'Please log in');
    }
    return auth.authenticate(token);
  }

  async function requireRole(ctx, ...roles) {
    const user = await requireUser(ctx);
    if (!roles.includes(user.role)) {
      throw new DomainError('FORBIDDEN', `This needs the ${roles.join(' or ')} role`);
    }
    return user;
  }

  return { requireUser, requireRole };
}
