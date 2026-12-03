import type { Clock } from '../engine';

export interface FakeClock extends Clock {
  /** Moves time forward, running each timer due on the way in order, and what it settles. */
  advance(ms: number): Promise<void>;
  /** Timers not run yet. */
  pending(): number;
}

/**
 * Lets every promise chain started so far run to its end: one turn of Node's event loop, which
 * comes after every pending microtask. `setTimeout(0)` would do the same a millisecond later, for
 * each timer the fake clock runs. Test support runs in Node only.
 */
export const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

/**
 * A clock the test drives: nothing happens until `advance`, so a retry, a timeout and a slow
 * answer happen in the order the test wrote, every run.
 */
export function fakeClock(start = 0): FakeClock {
  let now = start;
  let order = 0;
  const timers: { at: number; order: number; run: () => void }[] = [];
  return {
    now: () => now,
    after(ms, run) {
      const timer = { at: now + Math.max(0, ms), order: order++, run };
      timers.push(timer);
      return () => {
        const index = timers.indexOf(timer);
        if (index !== -1) timers.splice(index, 1);
      };
    },
    async advance(ms) {
      const target = now + ms;
      await settle();
      for (;;) {
        const due = timers
          .filter(({ at }) => at <= target)
          .sort((a, b) => a.at - b.at || a.order - b.order)[0];
        if (due === undefined) break;
        timers.splice(timers.indexOf(due), 1);
        now = due.at;
        due.run();
        await settle();
      }
      now = target;
    },
    pending: () => timers.length,
  };
}
