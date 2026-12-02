export const events = [
  {
    id: 'ev-1',
    title: 'Lagos Tech Meetup',
    city: 'Lagos',
    venue: 'Landmark Centre',
    startsAt: '2026-12-05T17:00:00.000Z',
    tiers: [
      { id: 'ti-1', name: 'General', priceCents: 500000, capacity: 100, sold: 40 },
      { id: 'ti-2', name: 'VIP', priceCents: 1500000, capacity: 10, sold: 10 },
    ],
  },
  {
    id: 'ev-2',
    title: 'Abuja Jazz Night',
    city: 'Abuja',
    venue: 'City Hall',
    startsAt: '2026-12-10T19:00:00.000Z',
    tiers: [
      { id: 'ti-3', name: 'General', priceCents: 300000, capacity: 50, sold: 20 },
    ],
  },
  {
    id: 'ev-3',
    title: 'Ibadan Food Fair',
    city: 'Ibadan',
    venue: 'Cocoa House Grounds',
    startsAt: '2026-12-12T11:00:00.000Z',
    tiers: [
      { id: 'ti-4', name: 'Entry', priceCents: 0, capacity: 200, sold: 150 },
      { id: 'ti-5', name: 'Tasting pass', priceCents: 250000, capacity: 30, sold: 5 },
    ],
  },
];
