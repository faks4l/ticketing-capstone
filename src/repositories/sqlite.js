function toEvent(row) {
  return row && {
    id: row.id,
    organizerId: row.organizer_id,
    title: row.title,
    city: row.city,
    venue: row.venue,
    startsAt: row.starts_at,
    status: row.status,
  };
}

function toTier(row) {
  return row && {
    id: row.id,
    eventId: row.event_id,
    name: row.name,
    priceCents: row.price_cents,
    capacity: row.capacity,
    sold: row.sold,
  };
}

function toBooking(row) {
  return row && {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    tierId: row.tier_id,
    quantity: row.quantity,
    amountCents: row.amount_cents,
    status: row.status,
    createdAt: row.created_at,
    ...(row.checked_in_at ? { checkedInAt: row.checked_in_at } : {}),
  };
}

function toUser(row) {
  return row && {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
  };
}

function toEntry(row) {
  return row && {
    id: row.id,
    tierId: row.tier_id,
    userId: row.user_id,
    quantity: row.quantity,
    status: row.status,
    offerExpiresAt: row.offer_expires_at,
    createdAt: row.created_at,
  };
}

export class SqliteRepository {
  #db;

  constructor(db) {
    this.#db = db;
  }

  #ensureUser(id) {
    this.#db.prepare('INSERT OR IGNORE INTO users (id) VALUES (?)').run(id);
  }

  async createUser(user) {
    this.#db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, email = excluded.email,
         password_hash = excluded.password_hash, role = excluded.role`,
    ).run(user.id, user.name, user.email, user.passwordHash, user.role);
    return this.getUserById(user.id);
  }

  async getUserByEmail(email) {
    return toUser(this.#db.prepare("SELECT * FROM users WHERE email = ? AND email <> ''").get(email)) ?? null;
  }

  async getUserById(id) {
    return toUser(this.#db.prepare('SELECT * FROM users WHERE id = ?').get(id)) ?? null;
  }

  async saveEvent(event) {
    this.#ensureUser(event.organizerId);
    this.#db.prepare(
      `INSERT INTO events (id, organizer_id, title, city, venue, starts_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title, city = excluded.city, venue = excluded.venue,
         starts_at = excluded.starts_at, status = excluded.status`,
    ).run(event.id, event.organizerId, event.title, event.city, event.venue, event.startsAt, event.status);
    return this.getEvent(event.id);
  }

  async getEvent(id) {
    return toEvent(this.#db.prepare('SELECT * FROM events WHERE id = ?').get(id)) ?? null;
  }

  async listEvents() {
    return this.#db.prepare('SELECT * FROM events').all().map(toEvent);
  }

  async saveTier(tier) {
    this.#db.prepare(
      `INSERT INTO ticket_tiers (id, event_id, name, price_cents, capacity, sold)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name, price_cents = excluded.price_cents, capacity = excluded.capacity`,
    ).run(tier.id, tier.eventId, tier.name, tier.priceCents, tier.capacity, tier.sold);
    return this.getTier(tier.id);
  }

  async getTier(id) {
    return toTier(this.#db.prepare('SELECT * FROM ticket_tiers WHERE id = ?').get(id)) ?? null;
  }

  async listTiersForEvent(eventId) {
    return this.#db.prepare('SELECT * FROM ticket_tiers WHERE event_id = ?').all(eventId).map(toTier);
  }

  // One atomic statement: check and take the seats together.
  async reserveSeats(tierId, quantity) {
    const result = this.#db
      .prepare('UPDATE ticket_tiers SET sold = sold + ? WHERE id = ? AND sold + ? <= capacity')
      .run(quantity, tierId, quantity);
    return result.changes === 1;
  }

  async releaseSeats(tierId, quantity) {
    this.#db.prepare('UPDATE ticket_tiers SET sold = MAX(0, sold - ?) WHERE id = ?').run(quantity, tierId);
  }

  async saveBooking(booking) {
    this.#ensureUser(booking.userId);
    this.#db.prepare(
      `INSERT INTO bookings (id, reference, user_id, tier_id, quantity, amount_cents, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(booking.id, booking.reference, booking.userId, booking.tierId, booking.quantity,
      booking.amountCents, booking.status, booking.createdAt);
    return this.getBookingByReference(booking.reference);
  }

  async getBookingByReference(reference) {
    return toBooking(this.#db.prepare('SELECT * FROM bookings WHERE reference = ?').get(reference)) ?? null;
  }

  async listBookingsForUser(userId) {
    return this.#db
      .prepare('SELECT * FROM bookings WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId)
      .map(toBooking);
  }

  async listPendingBookingsCreatedBefore(iso) {
    return this.#db
      .prepare("SELECT * FROM bookings WHERE status = 'pending' AND created_at < ?")
      .all(iso)
      .map(toBooking);
  }

  async addWaitlistEntry(entry) {
    this.#ensureUser(entry.userId);
    this.#db.prepare(
      `INSERT INTO waitlist_entries (id, tier_id, user_id, quantity, status, offer_expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(entry.id, entry.tierId, entry.userId, entry.quantity, entry.status, entry.offerExpiresAt, entry.createdAt);
    return this.getWaitlistEntry(entry.id);
  }

  async getWaitlistEntry(id) {
    return toEntry(this.#db.prepare('SELECT * FROM waitlist_entries WHERE id = ?').get(id)) ?? null;
  }

  async listWaitlist(tierId) {
    return this.#db
      .prepare("SELECT * FROM waitlist_entries WHERE tier_id = ? AND status IN ('waiting', 'offered') ORDER BY seq")
      .all(tierId)
      .map(toEntry);
  }

  async listWaitlistForUser(userId) {
    return this.#db
      .prepare("SELECT * FROM waitlist_entries WHERE user_id = ? AND status IN ('waiting', 'offered') ORDER BY seq")
      .all(userId)
      .map(toEntry);
  }

  async listExpiredOffers(iso) {
    return this.#db
      .prepare("SELECT * FROM waitlist_entries WHERE status = 'offered' AND offer_expires_at <= ? ORDER BY seq")
      .all(iso)
      .map(toEntry);
  }

  async updateWaitlistEntry(id, from, to, offerExpiresAt = null) {
    const result = this.#db
      .prepare('UPDATE waitlist_entries SET status = ?, offer_expires_at = COALESCE(?, offer_expires_at) WHERE id = ? AND status = ?')
      .run(to, offerExpiresAt, id, from);
    return result.changes === 1;
  }

  // One atomic statement: only a paid booking can be checked in, and only once.
  async checkInBooking(reference, iso) {
    const result = this.#db
      .prepare("UPDATE bookings SET status = 'checked_in', checked_in_at = ? WHERE reference = ? AND status = 'paid'")
      .run(iso, reference);
    return result.changes === 1;
  }

  async updateBookingStatus(reference, from, to) {
    const result = this.#db
      .prepare('UPDATE bookings SET status = ? WHERE reference = ? AND status = ?')
      .run(to, reference, from);
    return result.changes === 1;
  }
}
