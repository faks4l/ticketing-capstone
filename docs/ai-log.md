# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.

## Build 1

### Prompt 1: Build 1 prompt (docs/build-1.md)
- **What I asked:** Build the Build 1 domain core from an empty folder, following docs/build-1.md: errors, ids, a linked-list waitlist queue, inventory rules, a demo script and a benchmark. We did it one file at a time and I ran a check after each one.
- **What came back:** `src/domain/errors.js`, `ids.js`, `waitlistQueue.js`, `validation.js`, `inventory.js`, `scripts/demo.js` and `scripts/benchmark-lookup.js`, plus `demo` and `benchmark` scripts in package.json.
- **What was wrong (or "nothing"):**
  - The `package.json` made by `npm init -y` had a description copied from the README and no `"type": "module"`, so `import` would not have worked. It was replaced.
  - Cancelling a booking does not offer the freed seats to the waitlist yet. You can only see who is next with `nextOnWaitlist`.
  - `joinWaitlist` throws `NOT_SOLD_OUT`, a code the prompt did not list.
  - The benchmark only tests the worst case, the last booking in the array, so it shows the biggest possible gap.
  - The AI first assumed the instructor's repo was my own work and told me to fork it. I corrected that: it is only a guide, and the project is built from scratch.
- **Rules I was unsure about:** whether free tiers (price 0) are allowed (I kept them allowed), and whether `venue` is required (I kept it optional).
- **My own review:** (add what you notice when you read the code)

## Build 2

### Prompt 1: Build 2 prompt (docs/build-2.md)
- **What I asked:** Add a merge sort I write myself, publish and unpublish for events, search, filter and sort on event summaries, and tests for S02 to S06, working one file at a time and running a check after each.
- **What came back:** `src/domain/sorting.js`, `publishEvent`, `unpublishEvent` and `listEventSummaries` added to `inventory.js`, `src/domain/eventSearch.js`, and three test files (sorting, inventory, event search). The `test` script was added to package.json.
- **What was wrong (or "nothing"):**
  - The S04 criteria are meant to be written by me. The AI drafted them and put them into docs/build-2.md at my request. I read them and they match what the code does.
  - `unpublishEvent` does not check whether the event has bookings. Unpublishing an event with paid tickets is allowed for now.
  - `filterEvents` assumes every summary has a `venue` string. It works with our own summaries but would crash on one with no venue.
  - A date-only `to` is stretched to the end of the day in UTC, so an event near midnight in Lagos time could land on the wrong side. Dates are not timezone aware yet.
  - The inventory tests only cover the rules, not the HTTP side. That comes in Build 4.
- **Rules I was unsure about:** whether a free event (no price) should pass a max price filter (the AI left it out, as the prompt says), and whether an unpublished event with bookings should still be bookable.
- **My own review:** (add what you notice when you read the code)

## Build 3

(not started)
