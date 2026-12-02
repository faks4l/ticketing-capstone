import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';
import { requireString, optionalString } from '../domain/validation.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { signToken, verifyToken } from '../lib/token.js';

const ROLES = ['attendee', 'organizer', 'staff'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

export function createAuthService(repo, { secret, now = () => Date.now(), ttlSeconds = 3600 } = {}) {
  if (!secret) throw new Error('A token secret is required');
  const dummyHash = hashPassword('not-a-real-password');

  function tokenFor(user) {
    return signToken({ sub: user.id, role: user.role }, secret, { ttlSeconds, now });
  }

  return {
    async signup(input = {}) {
      const email = requireString(input.email, 'email').toLowerCase();
      if (!EMAIL.test(email)) throw new DomainError('VALIDATION', 'email must be a real email address');
      if (typeof input.password !== 'string' || input.password.length < 8) {
        throw new DomainError('VALIDATION', 'password must be at least 8 characters');
      }
      const role = input.role === undefined ? 'attendee' : input.role;
      if (!ROLES.includes(role)) {
        throw new DomainError('VALIDATION', `role must be one of: ${ROLES.join(', ')}`);
      }
      const name = optionalString(input.name, 'name');

      if (await repo.getUserByEmail(email)) {
        throw new DomainError('EMAIL_TAKEN', 'That email is already registered');
      }
      const user = await repo.createUser({
        id: newId(), name, email, role, passwordHash: await hashPassword(input.password),
      });
      return { user: publicUser(user), token: tokenFor(user) };
    },

    async login(input = {}) {
      const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
      const password = typeof input.password === 'string' ? input.password : '';
      const user = email ? await repo.getUserByEmail(email) : null;
      const ok = await verifyPassword(password, user ? user.passwordHash : await dummyHash);
      if (!user || !ok) {
        throw new DomainError('INVALID_CREDENTIALS', 'Wrong email or password');
      }
      return { user: publicUser(user), token: tokenFor(user) };
    },

    // Returns the user for a valid token, or throws UNAUTHENTICATED.
    async authenticate(token) {
      const claims = verifyToken(token, secret, { now });
      const user = claims ? await repo.getUserById(claims.sub) : null;
      if (!user) throw new DomainError('UNAUTHENTICATED', 'Please log in');
      return publicUser(user);
    },
  };
}
