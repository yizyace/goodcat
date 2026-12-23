import { describe, expect, it } from "vitest";
import { getBossStatus } from "../src/game/bossStatus";

it("returns no status without a boss", () => {
  expect(getBossStatus(null, 10_000)).toBeNull();
});

describe.each(["puppy", "burglar"] as const)("%s boss", (kind) => {
  const fresh = { kind, hitsTaken: 0, invulnUntil: 0, caught: false };
  const ready = { hits: 0, total: 3, state: "ready", seconds: null };

  it("starts ready", () => {
    expect(getBossStatus(fresh, 0)).toStrictEqual(ready);
  });

  describe.each([[1, 15_000], [2, 25_000]])("after hit %i", (hits, deadline) => {
    const boss = Object.freeze({ ...fresh, hitsTaken: hits, invulnUntil: deadline });

    it.each([
      [5000, 5], [4001, 5], [4000, 4], [3000, 3],
      [2000, 2], [1001, 2], [1000, 1], [1, 1],
    ])("rounds %i ms remaining up to %i seconds", (remaining, seconds) => {
      expect(getBossStatus(boss, deadline - remaining)).toStrictEqual({
        hits, total: 3, state: "shielded", seconds,
      });
    });

    it.each([0, 1])("is ready %i ms past the deadline", (offset) => {
      expect(getBossStatus(boss, deadline + offset)).toStrictEqual({ ...ready, hits });
    });

    it("holds the countdown until gameplay advances", () => {
      const paused = deadline - 1001;
      const expected = { hits, total: 3, state: "shielded", seconds: 2 };
      expect(getBossStatus(boss, paused)).toStrictEqual(expected);
      expect(getBossStatus(boss, paused)).toStrictEqual(expected);
      expect(getBossStatus(boss, paused + 1)).toStrictEqual({ ...expected, seconds: 1 });
      expect(boss).toStrictEqual({ ...fresh, hitsTaken: hits, invulnUntil: deadline });
    });
  });

  it("prioritizes capture over a future deadline and starts the next boss fresh", () => {
    const caught = { kind, hitsTaken: 3, invulnUntil: 35_000, caught: true };
    expect(getBossStatus(caught, 30_000)).toStrictEqual({
      hits: 3, total: 3, state: "caught", seconds: null,
    });
    expect(getBossStatus({ ...fresh }, 30_001)).toStrictEqual(ready);
  });
});
