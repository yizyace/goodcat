// The placement message after initials are submitted, played through the real game
// with keys. Only Luna's moonlight is widened, as in ./realGame.
//
// The saved list is read when the initials are submitted, so each test first plays
// to the score screen and then stores rows placed around the score it really made.
import { afterEach, describe, expect, it, vi } from "vitest";
import { boot, HERO_KEY, restoreGame, SCOREBOARD_KEY } from "./realGame";

const MISSED = "Not in the top ten this time. Well played!";
const place = (n: number) => `You are number ${n}!`;
/** Either result, so that a wrong place is caught as well as a missing one. */
const RESULT = /You are number|Not in the top ten/;
/** Stickers already earned, so that they do not take a turn in the header. */
const QUIET = { "goodcat.sticker.01": "yes", "goodcat.sticker.02": "yes" };
/** The harness's frame clock. */
const FRAME_MS = 16;
const frames = (ms: number) => Math.ceil(ms / FRAME_MS);
const TIMEOUT = 180_000;

afterEach(restoreGame);

type Mode = 1 | 2;
type Entry = { name: string; score: number; date: string };
type Board = { p1: Entry[]; p2: Entry[] };

const row = (name: string, score: number, date = "2026-01-02"): Entry => ({ name, score, date });
const rows = (prefix: string, count: number, score: number) =>
  Array.from({ length: count }, (_, i) => row(`${prefix}${i}`, score));
function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/**
 * The harness bot steers with the arrow keys, but in a two-player game it follows
 * the second hero, who moves with W A S D. While \`on\`, each arrow key is also
 * given to the game as its letter, so that both heroes move together.
 */
function pairedControls() {
  const letters: Record<string, string> = { ArrowUp: "w", ArrowLeft: "a", ArrowDown: "s", ArrowRight: "d" };
  const controls = { on: false };
  const stubGlobal = vi.stubGlobal.bind(vi);
  vi.spyOn(vi, "stubGlobal").mockImplementation((name, value: any) => {
    if (name !== "window") return stubGlobal(name, value);
    const listen = value.addEventListener;
    return stubGlobal(name, {
      ...value,
      addEventListener: (type: string, fn: (event: { key: string }) => void) => listen(type, (event: { key: string }) => {
        fn(event);
        const letter = letters[event.key];
        if (controls.on && letter) fn({ ...event, key: letter });
      }),
    });
  });
  return controls;
}

/** Plays every level to the score screen and waits there. */
async function toScoreScreen(mode: Mode) {
  const paired = pairedControls();
  const game = await boot({ [HERO_KEY]: "luna", ...QUIET });
  const title = () => String(document.getElementById("title")!.textContent);
  const start = () => {
    for (const key of mode === 1 ? ["1", "Enter", "Enter"] : ["2", "Enter", "Enter", "Enter"]) game.press(key);
  };
  start();
  paired.on = mode === 2;
  game.finishRun();
  paired.on = false;
  const final = Number(game.header().replace(/,/g, ""));
  expect(final).toBeGreaterThan(10);

  /** Ticks, failing if either result is in the header on any frame. */
  const noResult = (ms: number) => {
    for (let i = 0; i < frames(ms); i++) {
      game.tick();
      expect(title(), `header after ${(i + 1) * FRAME_MS}ms`).not.toMatch(RESULT);
    }
  };
  // Long enough for every message queued during the run to have had its turn.
  noResult(12_000);

  return {
    game, title, start, noResult, final,
    store(board: Board) { localStorage.setItem(SCOREBOARD_KEY, JSON.stringify(board)); },
    saved: () => JSON.parse(game.board()!) as Board,
    /** Ticks until a result is in the header, and checks that it is the expected one. */
    awaitResult(expected: string) {
      for (let i = 0; i < frames(10_000) && !RESULT.test(title()); i++) game.tick();
      expect(title()).toBe(expected);
    },
    /** A result stays for a few seconds, then goes and does not come back. */
    expires(expected: string) {
      let shown = 0;
      while (title() === expected && shown <= frames(6000)) { game.tick(); shown++; }
      expect(shown * FRAME_MS, "time on screen").toBeGreaterThanOrEqual(2000);
      expect(shown * FRAME_MS, "time on screen").toBeLessThanOrEqual(6000);
      noResult(8000);
      expect(game.onScoreScreen(), "cleared by time, not by leaving").toBe(true);
    },
    /** Leaves the score screen, then plays on into the next game. */
    leaveAndStartAgain(key: string) {
      game.press(key);
      expect(game.onTitle()).toBe(true);
      expect(title()).not.toMatch(RESULT);
      noResult(8000);
      start();
      expect(game.onTitle()).toBe(false);
      expect(game.onScoreScreen()).toBe(false);
      noResult(12_000);
    },
  };
}

describe("score placement in the header", () => {
  it("counts higher and tied one-player rows, below the five on screen, and expires", async () => {
    const run = await toScoreScreen(1);
    const { game, final } = run;
    const higher = rows("H", 4, final + 1);
    // Rows already stored stay ahead of a new row with the same score.
    const tied = [row("TA", final), row("AAA", final, "2025-12-31")];
    const lower = rows("L", 4, final - 1);
    // The other list would give first place.
    const other = [row("TWO", 1)];
    run.store({ p1: [...higher, ...tied, ...lower], p2: other });

    game.press("Enter");
    run.awaitResult(place(7));

    expect(run.saved()).toEqual({
      p1: [...higher, ...tied, row("AAA", final, today()), ...lower.slice(0, 3)],
      p2: other,
    });
    for (const text of [`Final score: ${final.toLocaleString()}`, "Every kitten is home.", "1-Player Top Scores", "H0", "H3", "TA", "Press ENTER to play again"]) {
      expect(game.shows(text), text).toBe(true);
    }
    expect(game.shows("Enter your initials:")).toBe(false);
    expect(game.shows("L0"), "only five rows are drawn").toBe(false);

    run.expires(place(7));
    game.press("Enter");
    expect(game.onTitle()).toBe(true);
    run.noResult(8000);
  }, TIMEOUT);

  it("places tenth in the two-player list, and Enter clears it before the next game", async () => {
    const run = await toScoreScreen(2);
    const { game, final } = run;
    const higher = rows("H", 9, final + 1);
    const other = [row("ONE", 1)];
    run.store({ p1: other, p2: [...higher, row("LOW", final - 1)] });

    game.press("Enter");
    run.awaitResult(place(10));

    expect(run.saved()).toEqual({ p1: other, p2: [...higher, row("AAA", final, today())] });
    expect(game.shows("2-Player Top Scores")).toBe(true);
    run.leaveAndStartAgain("Enter");
  }, TIMEOUT);

  // The stored rows are identical to the submitted one in name, score and date, so
  // finding a matching row in the saved list does not mean the new one was kept.
  it("says a two-player score missed out when ten identical rows are ahead of it", async () => {
    const run = await toScoreScreen(2);
    const { game, final } = run;
    const full = Array.from({ length: 10 }, () => row("AAA", final, today()));
    run.store({ p1: [], p2: full });

    game.press("Enter");
    run.awaitResult(MISSED);

    expect(run.saved()).toEqual({ p1: [], p2: full });
    run.expires(MISSED);
  }, TIMEOUT);

  it("says a one-player score missed out below ten higher rows", async () => {
    const run = await toScoreScreen(1);
    const { game, final } = run;
    const full = rows("H", 10, final + 1);
    run.store({ p1: full, p2: [] });

    game.press("Enter");
    run.awaitResult(MISSED);

    expect(run.saved()).toEqual({ p1: full, p2: [] });
    expect(game.shows("Press ENTER to play again")).toBe(true);
    run.leaveAndStartAgain("Enter");
  }, TIMEOUT);

  // Leaving at once: a result still waiting behind another message must be dropped.
  it("never shows a result when the score screen is left straight after submitting", async () => {
    const run = await toScoreScreen(1);
    run.store({ p1: [], p2: [] });

    run.game.press("Enter");
    run.leaveAndStartAgain("Enter");

    expect(run.saved().p1).toEqual([row("AAA", run.final, today())]);
  }, TIMEOUT);
});
