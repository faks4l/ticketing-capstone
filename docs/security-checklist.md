# Security checklist (Build 9)

What we protect, and how.

| What | How |
|---|---|
| Passwords | Hashed with scrypt and a random salt per password. Never stored, logged or returned. Compared in constant time. |
| Login tokens | HS256 signed, they expire, and a token whose header says another algorithm (like none) is refused. Secret comes from TOKEN_SECRET. |
| QR tickets | HMAC-SHA256 signed, compared in constant time. Payload has only the booking reference and a time, no name or email. Uses TICKET_SECRET, different from the login secret. |
| Roles | Checked on the server for every protected route. The page only hides buttons. |
| Other people's data | An attendee can only read their own bookings. An organizer can only change their own events. |
| Last seat, double cancel, double scan | One atomic database statement decides the winner each time. |
| SQL injection | Every query uses ? placeholders. SQL is never built by joining strings. |
| Script injection | Page text is set with textContent, never innerHTML. The Content-Security-Policy allows scripts only from our own site, with no inline scripts. |
| Brute force | Login, signup and check-in are rate limited per IP address (429 RATE_LIMITED). |
| Errors | One shape for every error. Stack traces stay in the server terminal. |
| Secrets | Kept in environment variables. .env is in .gitignore. .env.example has no real values. |

## Known limits

- The rate limiter and the payment-in-progress set live in memory, so they cover one server process only.
- Anyone can sign up as organizer or staff. A real system would approve these accounts.
- The login token is kept in sessionStorage, which any script on the page can read. The CSP reduces that risk but does not remove it.
- Staff accounts are not tied to one event.
- The payment gateway is a mock.
