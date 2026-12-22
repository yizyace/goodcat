import { describe, expect, it, vi } from "vitest";
import { formatBossStatus, type BossStatusInput } from "../src/game/bossStatus";

const kinds = ["puppy", "burglar"] as const;

function boss(
  kind: BossStatusInput["kind"],
  hitsTaken = 0,
  invulnUntil = 0,
  caught = false
): BossStatusInput {
  return { kind, hitsTaken, invulnUntil, caught };
}

describe("formatBossStatus", () => {
  it("returns null when there is no boss", () => {
    expect(formatBossStatus(null, 3, 0)).toBeNull();
    expect(formatBossStatus(null, 3, 15000)).toBeNull();
  });

  describe.each(kinds)("%s boss", (kind) => {
    it.each([0, 1, 60000])("reads a fresh boss as ready at %i ms", (now) => {
      expect(formatBossStatus(boss(kind), 3, now)).toBe("Boss hits: 0/3 · Ready");
    });

    it.each([
      [10000, 5],
      [10999, 5],
      [11000, 4],
      [12000, 3],
      [13000, 2],
      [13999, 2],
      [14000, 1],
      [14999, 1],
    ])("counts the first shield at %i ms as %is", (now, seconds) => {
      expect(formatBossStatus(boss(kind, 1, 15000), 3, now)).toBe(
        `Boss hits: 1/3 · Shielded ${seconds}s`
      );
    });

    it.each([15000, 15001])("is ready after the first hit at %i ms", (now) => {
      expect(formatBossStatus(boss(kind, 1, 15000), 3, now)).toBe("Boss hits: 1/3 · Ready");
    });

    it.each([
      [20000, "Boss hits: 2/3 · Shielded 5s"],
      [24999, "Boss hits: 2/3 · Shielded 1s"],
      [25000, "Boss hits: 2/3 · Ready"],
      [25001, "Boss hits: 2/3 · Ready"],
    ])("reads the second hit at %i ms", (now, expected) => {
      expect(formatBossStatus(boss(kind, 2, 25000), 3, now)).toBe(expected);
    });

    it("reads caught without a timer, even before the deadline", () => {
      const caught = boss(kind, 3, 30000, true);
      expect(formatBossStatus(caught, 3, 25000)).toBe("Boss hits: 3/3 · Caught");
      expect(formatBossStatus(caught, 3, 30000)).toBe("Boss hits: 3/3 · Caught");
      expect(formatBossStatus(caught, 3, 30001)).toBe("Boss hits: 3/3 · Caught");
    });

    it("starts fresh when a new boss replaces a caught one", () => {
      expect(formatBossStatus(boss(kind, 3, 30000, true), 3, 25000)).toBe(
        "Boss hits: 3/3 · Caught"
      );
      expect(formatBossStatus(boss(kind), 3, 25000)).toBe("Boss hits: 0/3 · Ready");
    });
  });

  it("holds while gameplay time is frozen, then follows the supplied time", () => {
    const input = Object.freeze(boss("puppy", 1, 15000));
    const wallClock = vi.spyOn(Date, "now");
    const monotonicClock = vi.spyOn(performance, "now");
    try {
      const frozen = [0, 1, 2].map(() => formatBossStatus(input, 3, 12500));
      const advanced = formatBossStatus(input, 3, 13000);

      expect(frozen).toEqual(Array(3).fill("Boss hits: 1/3 · Shielded 3s"));
      expect(advanced).toBe("Boss hits: 1/3 · Shielded 2s");
      expect(input).toEqual({ kind: "puppy", hitsTaken: 1, invulnUntil: 15000, caught: false });
      expect(wallClock).not.toHaveBeenCalled();
      expect(monotonicClock).not.toHaveBeenCalled();
    } finally {
      wallClock.mockRestore();
      monotonicClock.mockRestore();
    }
  });

  it("uses the supplied hit target instead of a hardcoded three", () => {
    expect(formatBossStatus(boss("burglar", 4), 7, 0)).toBe("Boss hits: 4/7 · Ready");
    expect(formatBossStatus(boss("puppy", 1, 5000), 2, 0)).toBe("Boss hits: 1/2 · Shielded 5s");
    expect(formatBossStatus(boss("puppy", 5, 0, true), 5, 0)).toBe("Boss hits: 5/5 · Caught");
  });
});
