import { afterAll, beforeAll, describe, expect, it } from "vitest";

// These tests record the delay the Vitest runner really passes to its timer for
// a probe test or hook, so they see the limit actually applied. Nothing waits
// for a limit to expire.
//
// Vitest 2.1.9 has no public getter for this. The runner takes its timers from
// an internal global when a test or hook is registered. If an upgrade changes
// that, the explicit-timeout test below fails instead of the file passing blind.

const MINIMUM_MS = 60_000;
const EXPLICIT_MS = 1_234;

type Timers = { setTimeout: (callback: () => void, ms: number) => unknown };

const globals = globalThis as unknown as Record<symbol, Timers>;
const safeTimersKey = Object.getOwnPropertySymbols(globalThis).find(
  (symbol) => symbol.description === "vitest:SAFE_TIMERS",
);
if (!safeTimersKey) throw new Error("Vitest safe timers not found");

const applied: Record<string, number> = {};

// Registers one test or hook with a timer that notes its delay under `name`.
function probe(name: string, register: () => void): void {
  const original = globals[safeTimersKey!]!;
  globals[safeTimersKey!] = {
    ...original,
    setTimeout: (callback, ms) => {
      applied[name] = ms;
      return original.setTimeout(callback, ms);
    },
  };
  try {
    register();
  } finally {
    globals[safeTimersKey!] = original;
  }
}

// The runner arms the timer just after calling the body, so yield once first.
// No timer at all means no limit (configured as 0 or Infinity).
async function appliedLimit(name: string): Promise<number> {
  await Promise.resolve();
  return applied[name] ?? Infinity;
}

describe("effective Vitest timeouts", () => {
  probe("beforeAll", () => beforeAll(async () => {}));

  probe("afterAll", () =>
    afterAll(async () => {
      expect(await appliedLimit("afterAll")).toBeGreaterThanOrEqual(MINIMUM_MS);
    }),
  );

  probe("test", () =>
    it("gives an ordinary test at least 60 seconds", async () => {
      expect(await appliedLimit("test")).toBeGreaterThanOrEqual(MINIMUM_MS);
    }),
  );

  probe("explicit", () =>
    it(
      "keeps a test's own explicit timeout",
      async () => {
        expect(await appliedLimit("explicit")).toBe(EXPLICIT_MS);
      },
      EXPLICIT_MS,
    ),
  );

  it("gives lifecycle hooks at least 60 seconds", async () => {
    expect(await appliedLimit("beforeAll")).toBeGreaterThanOrEqual(MINIMUM_MS);
  });
});
