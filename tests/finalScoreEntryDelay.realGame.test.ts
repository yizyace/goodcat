// Leaving or restarting a completed seven-level run before its delayed score screen
// opens, played through the real game with keys. Only Luna's moonlight is widened,
// as in ./realGame.
import { afterEach, describe, expect, it } from "vitest";
import { boot, HERO_KEY, restoreGame } from "./realGame";

/** The harness's frame clock. */
const FRAME_MS = 16;
/** How long a finished run stays on screen before score entry. */
const DELAY_MS = 1800;
const TIMEOUT = 180_000;

afterEach(restoreGame);

type Game = Awaited<ReturnType<typeof boot>>;

async function play() {
  const game = await boot({ [HERO_KEY]: "luna" });
  game.start();
  return game;
}

/** The last level's completion banner is up and score entry is still to come. */
const onFinalBanner = (game: Game) =>
  game.shows("Level 7 of 7") && (game.shows("All saved +") || game.shows("All kitties saved!"));

function finishToBanner(game: Game) {
  game.finishRun(() => onFinalBanner(game));
  expect(game.onScoreScreen()).toBe(false);
}

/** Watches every frame until well after a pending score screen would have opened. */
function expectNoScoreScreen(game: Game, stillThere: () => boolean = () => true) {
  for (let i = 0; i < Math.ceil((DELAY_MS * 2) / FRAME_MS); i++) {
    game.tick();
    expect(game.onScoreScreen(), `score screen after ${(i + 1) * FRAME_MS}ms`).toBe(false);
    expect(stillThere()).toBe(true);
  }
  // Keys that would submit initials, had score entry opened out of sight.
  game.press("Enter");
  expect(game.board(), "nothing was saved").toBeUndefined();
}

const leaveForTitle: [string, string[]][] = [
  ["Escape", ["Escape"]],
  ["P, T, Enter", ["p", "t", "Enter"]],
];

describe("leaving a completed run during the score-entry delay", () => {
  it.each(leaveForTitle)("stays on the title after %s, and saves nothing", async (_name, keys) => {
    const game = await play();
    finishToBanner(game);
    for (const key of keys) game.press(key);
    expect(game.onTitle()).toBe(true);
    expect(game.board()).toBeUndefined();

    // Enter is not pressed on the title here: it would leave the title.
    for (let i = 0; i < Math.ceil((DELAY_MS * 2) / FRAME_MS); i++) {
      game.tick();
      expect(game.onScoreScreen()).toBe(false);
      expect(game.onTitle()).toBe(true);
    }
    expect(game.board()).toBeUndefined();
  }, TIMEOUT);

  it("does not open the old score screen over a run started before the delay is over", async () => {
    const game = await play();
    finishToBanner(game);
    game.press("Escape");
    game.start();
    expect(game.header()).toBe("0");
    expectNoScoreScreen(game, () => game.shows("Level 1 of 7"));
  }, TIMEOUT);

  it("restarts after P, R, Enter, and the new run plays on to its own score screen", async () => {
    const game = await play();
    finishToBanner(game);
    for (const key of ["p", "r", "Enter"]) game.press(key);
    expect(game.header()).toBe("0");
    expect(game.shows("Level 1 of 7")).toBe(true);
    expect(game.shows("PAUSED"), "a restarted run waits paused").toBe(true);

    game.press("p");
    expect(game.shows("PAUSED")).toBe(false);
    expectNoScoreScreen(game, () => game.shows("Level 1 of 7"));

    finishToBanner(game);
    const final = game.header();
    expect(final).not.toBe("0");

    // The existing delay: not yet at 1.6 seconds, open by 1.92.
    for (let i = 0; i < 100; i++) {
      game.tick();
      expect(game.onScoreScreen()).toBe(false);
    }
    for (let i = 0; i < 20; i++) game.tick();
    expect(game.onScoreScreen()).toBe(true);
    expect(game.header()).toBe(final);
    expect(game.shows(`Final score: ${final}`)).toBe(true);
    expect(game.board()).toBeUndefined();

    game.press("ArrowDown");
    expect(game.initials()).toBe("BAA");
    game.press("Enter");
    const saved = JSON.parse(game.board()!) as { p1: { name: string; score: number }[]; p2: unknown[] };
    expect(saved.p1).toMatchObject([{ name: "BAA", score: Number(final.replace(/,/g, "")) }]);
    expect(saved.p1).toHaveLength(1);
    expect(saved.p2).toEqual([]);
  }, TIMEOUT);
});
