export const systemClock = {
  now: () => Date.now(),
};

// For tests: a clock you can set and move forward yourself.
export function createFakeClock(startMs = 0) {
  let current = startMs;
  return {
    now: () => current,
    set(ms) { current = ms; },
    advance(ms) { current += ms; },
  };
}
