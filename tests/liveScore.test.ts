// The shared reset helper's exact contract. The paths that use it are played
// through the real game in liveScoreReset.test.ts.
import { describe, expect, it, vi } from "vitest";
import { resetLiveScore } from "../src/liveScore";

describe("resetLiveScore", () => {
  it.each([
    [275, "275"],
    [12_500, "12,500"],
    [0, "0"],
  ])("sets a score of %s to zero in both the value and the header", (score, text) => {
    const state = { score, header: { textContent: text } };
    resetLiveScore(state);
    expect(state).toEqual({ score: 0, header: { textContent: "0" } });
  });

  it("writes through an adapter to the live binding", () => {
    let live = 4_200;
    const header = { textContent: "4,200" as string | null };
    resetLiveScore({
      get score() { return live; },
      set score(value) { live = value; },
      header,
    });
    expect(live).toBe(0);
    expect(header.textContent).toBe("0");
  });

  it("does not touch storage", () => {
    const storage = { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() };
    vi.stubGlobal("localStorage", storage);
    try {
      resetLiveScore({ score: 90, header: { textContent: "90" } });
      for (const call of Object.values(storage)) expect(call).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
