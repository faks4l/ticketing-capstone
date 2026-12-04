export class MemoryRepository {
  #events = new Map();
  #tiers = new Map();
  #bookings = new Map();
  #byReference = new Map();
  #users = new Map();
  #waitlist = [];

  async saveEvent(event) {
    this.#events.set(event.id, { ...event });
    return { ...event };
  }

  async getEvent(id) {
    const event = this.#events.get(id);
    return event ? { ...event } : null;
  }

  async listEvents() {
    return [...this.#events.values()].map((e) => ({ ...e }));
  }

  async saveTier(tier) {
    this.#tiers.set(tier.id, { ...tier });
    return { ...tier };
  }

  async getTier(id) {
    const tier = this.#tiers.get(id);
    return tier ? { ...tier } : null;
  }

  async listTiersForEvent(eventId) {
    return [...this.#tiers.values()]
      .filter((t) => t.eventId === eventId)
      .map((t) => ({ ...t }));
  }

  // Takes the seats only if enough are left. Returns true if we got them.
  async reserveSeats(tierId, quantity) {
    const tier = this.#tiers.get(tierId);
    if (!tier || tier.sold + quantity > tier.capacity) return false;
    tier.sold += quantity;
    return true;
  }

  async releaseSeats(tierId, quantity) {
    const tier = this.#tiers.get(tierId);
    if (tier) tier.sold = Math.max(0, tier.sold - quantity);
  }

  async saveBooking(booking) {
    this.#bookings.set(booking.id, { ...booking });
    this.#byReference.set(booking.reference, booking.id);
    return { ...booking };
  }

  async getBookingByReference(reference) {
    const id = this.#byReference.get(reference);
    const booking = id ? this.#bookings.get(id) : null;
    return booking ? { ...booking } : null;
  }

  // Changes the status only if it is still `from`. Returns true if it worked.
  async updateBookingStatus(reference, from, to) {
    const id = this.#byReference.get(reference);
    const booking = id ? this.#bookings.get(id) : null;
    if (!booking || booking.status !== from) return false;
    booking.status = to;
    return true;
  }

  async createUser(user) {
    this.#users.set(user.id, { ...user });
    return { ...user };
  }

  async getUserByEmail(email) {
    for (const u of this.#users.values()) if (u.email === email) return { ...u };
    return null;
  }

  async getUserById(id) {
    const u = this.#users.get(id);
    return u ? { ...u } : null;
  }

  async listBookingsForUser(userId) {
    return [...this.#bookings.values()].filter((b) => b.userId === userId).map((b) => ({ ...b }));
  }

  async listPendingBookingsCreatedBefore(iso) {
    return [...this.#bookings.values()]
      .filter((b) => b.status === 'pending' && b.createdAt < iso)
      .map((b) => ({ ...b }));
  }

  async addWaitlistEntry(entry) {
    this.#waitlist.push({ ...entry });
    return { ...entry };
  }

  async getWaitlistEntry(id) {
    const e = this.#waitlist.find((x) => x.id === id);
    return e ? { ...e } : null;
  }

  async listWaitlist(tierId) {
    return this.#waitlist
      .filter((e) => e.tierId === tierId && (e.status === 'waiting' || e.status === 'offered'))
      .map((e) => ({ ...e }));
  }

  async listExpiredOffers(iso) {
    return this.#waitlist
      .filter((e) => e.status === 'offered' && e.offerExpiresAt <= iso)
      .map((e) => ({ ...e }));
  }

  // Changes the status only if it is still `from`. Returns true if it worked.
  async updateWaitlistEntry(id, from, to, offerExpiresAt = null) {
    const e = this.#waitlist.find((x) => x.id === id);
    if (!e || e.status !== from) return false;
    e.status = to;
    if (offerExpiresAt) e.offerExpiresAt = offerExpiresAt;
    return true;
  }

  async listWaitlistForUser(userId) {
    return this.#waitlist
      .filter((e) => e.userId === userId && (e.status === 'waiting' || e.status === 'offered'))
      .map((e) => ({ ...e }));
  }

  async checkInBooking(reference, iso) {
    const id = this.#byReference.get(reference);
    const booking = id ? this.#bookings.get(id) : null;
    if (!booking || booking.status !== 'paid') return false;
    booking.status = 'checked_in';
    booking.checkedInAt = iso;
    return true;
  }
}
