import { describe, expect, it } from "vitest";
import { handleGuideKey, type GuideState, type PlayerCount } from "../src/keyboardGuide";

const title = (n: PlayerCount, h: PlayerCount = n): GuideState => ({ screen: "title", playerCount: n, highlightedPlayerCount: h });
const open = (n: PlayerCount): GuideState => handleGuideKey(title(n), "h", false).state;

describe.each([1, 2] as PlayerCount[])("keyboard guide (%i player)", (n) => {
  it("H and uppercase H open the guide from title, preserving counts", () => {
    for (const k of ["h", "H"]) {
      const r = handleGuideKey(title(n), k, false);
      expect(r.action).toBe("open");
      expect(r.state).toEqual({ screen: "guide", page: 1, playerCount: n, highlightedPlayerCount: n });
    }
  });

  it("preserves a highlighted count that differs from the confirmed count", () => {
    const other = (n === 1 ? 2 : 1) as PlayerCount;
    const o = handleGuideKey(title(n, other), "h", false).state;
    const c = handleGuideKey(o, "Escape", false);
    expect(c.state).toEqual(title(n, other));
  });

  it.each(["Arrow", ""])("pages with %s direction keys, respecting boundaries and repeats", prefix => {
    const first: GuideState = { ...title(n, n === 1 ? 2 : 1), screen: "guide" };
    const second: GuideState = { ...first, page: 2 };
    const right = prefix + "Right";
    const left = prefix + "Left";
    expect(handleGuideKey(Object.freeze(first), right, false)).toEqual({ action: "page", state: second });
    expect(handleGuideKey(Object.freeze(second), left, false)).toEqual({ action: "page", state: { ...first, page: 1 } });
    for (const [state, key, repeat] of [[first, left, false], [second, right, false], [first, right, true], [second, left, true]] as const) {
      expect(handleGuideKey(state, key, repeat)).toEqual({ action: "ignore", state });
    }
  });

  it.each(["h", "H", "Escape"])("%s closes either page and resets on reopening", k => {
    for (const page of [1, 2] as const) {
      const state = { ...open(n), page };
      expect(handleGuideKey(state, k, true)).toEqual({ action: "ignore", state });
      const result = handleGuideKey(state, k, false);
      expect(result).toEqual({ action: "close", state: title(n) });
      expect(handleGuideKey(result.state, "H", false).state.page).toBe(1);
    }
  });

  it.each(["ArrowUp", "ArrowDown", "ArrowLeft", "w", "a", "s", "d", "1", "2", "Enter", " ", "p", "c", "r", "t"])(
    "%s is ignored while open",
    (k) => {
      const o = open(n);
      const r = handleGuideKey(o, k, false);
      expect(r.action).toBe("ignore");
      expect(r.state).toEqual(o);
    },
  );

  it("repeat events cannot close, open, or change selection", () => {
    const o = open(n);
    for (const k of ["h", "H", "Escape", "ArrowLeft", "Enter"]) {
      const r = handleGuideKey(o, k, true);
      expect(r.action).not.toBe("close");
      expect(r.state).toEqual(o);
    }
    const t = handleGuideKey(title(n), "h", true);
    expect(t.action).not.toBe("open");
    expect(t.state).toEqual(title(n));
  });

  it.each(["playing", "paused"] as const)("H is a no-op during %s", (screen) => {
    const s: GuideState = { screen, playerCount: n, highlightedPlayerCount: n };
    for (const k of ["h", "H"]) {
      const r = handleGuideKey(s, k, false);
      expect(r.action).toBe("none");
      expect(r.state).toEqual(s);
    }
  });

  it("non-guide keys on title are left to the consumer", () => {
    const r = handleGuideKey(title(n), "ArrowRight", false);
    expect(r.action).toBe("none");
    expect(r.state).toEqual(title(n));
  });

  it("Escape on title does not open the guide", () => {
    expect(handleGuideKey(title(n), "Escape", false).action).not.toBe("open");
  });
});
