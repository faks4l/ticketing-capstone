import { systemClock } from '../lib/clock.js';

// Cancels pending bookings older than the hold time and releases their seats.
// The compare-and-set means a booking is only released once, even if the job overlaps itself.
export async function expirePendingBookings(repo, { clock = systemClock, holdMs = 5 * 60 * 1000, onSeatsFreed = async () => {} } = {}) {
  const cutoff = new Date(clock.now() - holdMs).toISOString();
  let expired = 0;
  for (const booking of await repo.listPendingBookingsCreatedBefore(cutoff)) {
    const changed = await repo.updateBookingStatus(booking.reference, 'pending', 'cancelled');
    if (changed) {
      await repo.releaseSeats(booking.tierId, booking.quantity);
      await onSeatsFreed(booking.tierId);
      expired++;
    }
  }
  return expired;
}

// One pass of all the background work.
export async function runMaintenance(repo, waitlist, options = {}) {
  const bookings = await expirePendingBookings(repo, { ...options, onSeatsFreed: waitlist.offerNext });
  const offers = await waitlist.expireOffers();
  return { bookings, offers };
}
