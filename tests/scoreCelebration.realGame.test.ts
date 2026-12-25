// The completed-game celebration, on the score screen and in the header, played
// through the real game with keys. Only Luna's moonlight is widened, as in ./realGame.
import { afterEach, describe, expect, it } from "vitest";
import { boot, HERO_KEY, restoreGame } from "./realGame";

const HEADING = "YOU DID IT!";
const HOME = "Every kitten is home.";
const SAVED = "Picture saved to this device";
const OPENING_TITLE = "Super Kitties";
/** The harness's frame clock. */
const FRAME_MS = 16;
/** Longer than every message that can be waiting in the header. */
const IDLE_FRAMES = 1000;
const TIMEOUT = 180_000;
/** Stickers already earned, so that they do not take a turn in the header. */
const QUIET = { "goodcat.sticker.01": "yes", "goodcat.sticker.02": "yes" };

afterEach(restoreGame);

async function play() {
  const game = await boot({ [HERO_KEY]: "luna", ...QUIET });
  // Keep each canvas line whole, so that the two lines can be told apart.
  let lines: string[] = [];
  const context = (document.getElementById("game") as HTMLCanvasElement).getContext("2d")!;
  const fillText = context.fillText;
  context.fillText = (...args: Parameters<typeof fillText>) => { lines.push(args[0]); fillText(...args); };
  const title = () => String(document.getElementById("title")!.textContent);
  for (const key of ["1", "Enter", "Enter"]) game.press(key);
  const titles: string[] = [];
  const tick = () => { game.tick(); titles.push(title()); };
  return {
    game, titles,
    /** Every line of canvas text in one new frame. */
    frameLines() {
      lines = [];
      tick();
      return lines;
    },
    /** Lets the bot play, noting the header after every frame. */
    until(done: () => boolean) {
      game.finishRun(() => { titles.push(title()); return done(); });
    },
    idle(count = IDLE_FRAMES) {
      for (let i = 0; i < count; i++) tick();
    },
  };
}

/** How many separate times a header message came up. */
const appearances = (titles: string[], message: string) =>
  titles.filter((t, i) => t === message && titles[i - 1] !== message).length;

/** One message's turn: "a few seconds", and not two copies run together. */
function expectOneShortTurn(titles: string[]) {
  expect(appearances(titles, HOME), "times the message came up").toBe(1);
  const ms = titles.filter((t) => t === HOME).length * FRAME_MS;
  expect(ms).toBeGreaterThanOrEqual(2000);
  expect(ms).toBeLessThanOrEqual(5000);
}

/** Frames noted before the seeded run reaches the score screen. */
let runLength: number | undefined;

describe("finishing all seven levels", () => {
  it("celebrates on the score screen before and after saving, says so once, and not in the next game", async () => {
    const run = await play();
    run.until(run.game.onScoreScreen);
    runLength = run.titles.length;
    const opened = run.titles.length - 1;

    /** Both lines, each on its own, and no trace of the old heading. */
    const expectCelebration = () => {
      const lines = run.frameLines();
      expect(lines).toContain(HEADING);
      expect(lines).toContain(HOME);
      expect(lines.filter((line) => line.includes("GAME OVER"))).toEqual([]);
    };
    expectCelebration();

    run.idle();
    const onScreen = run.titles.slice(opened);
    expectOneShortTurn(onScreen);
    expect(onScreen.at(-1)).toContain(OPENING_TITLE);
    expectCelebration();

    const final = run.game.header();
    expect(run.game.shows(`Final score: ${final}`)).toBe(true);
    for (const key of ["ArrowUp", "ArrowRight", "ArrowDown"]) run.game.press(key);
    expect(run.game.initials()).toBe("ZBA");

    const saving = run.titles.length;
    run.game.press("Enter");
    run.idle();
    expectCelebration();
    expect(run.game.shows("Enter your initials:")).toBe(false);
    expect(run.game.shows(`Final score: ${final}`)).toBe(true);
    expect(run.game.shows("1-Player Top Scores")).toBe(true);
    expect(run.game.shows("ZBA"), "the saved entry is listed").toBe(true);
    const saved = JSON.parse(run.game.board()!) as { p1: { name: string; score: number }[] };
    expect(saved.p1).toMatchObject([{ name: "ZBA", score: Number(final.replace(/,/g, "")) }]);
    expect(appearances(run.titles.slice(saving), HOME), "saving does not repeat it").toBe(0);

    // Leave the score screen and start again.
    for (const key of ["Enter", "Enter", "Enter"]) run.game.press(key);
    expect(run.game.onScoreScreen()).toBe(false);
    expect(run.game.header()).toBe("0");
    const next = run.titles.length;
    run.idle();
    expect(run.titles.slice(next)).not.toContain(HOME);
    expect(run.game.shows(HEADING)).toBe(false);
    expect(run.game.shows(HOME)).toBe(false);
  }, TIMEOUT);

  it("waits for a message already in the header, then takes its turn", async () => {
    if (runLength === undefined) {
      const reference = await play();
      reference.until(reference.game.onScoreScreen);
      runLength = reference.titles.length;
      restoreGame();
    }
    // Shortly before the end, pause, save a picture and carry on.
    const at = runLength - 40;
    const run = await play();
    let asked = false;
    run.until(() => {
      if (!asked && run.titles.length >= at) {
        asked = true;
        for (const key of ["p", "n", "p"]) run.game.press(key);
      }
      return run.game.onScoreScreen();
    });
    const opened = run.titles.length - 1;
    expect(run.titles[opened], "the earlier message is still up as the screen opens").toBe(SAVED);
    run.idle();

    const first = run.titles.indexOf(HOME);
    expect(first).toBeGreaterThan(opened);
    expect(run.titles[first - 1], "it follows straight after").toBe(SAVED);
    // The earlier message keeps its full three seconds.
    const saved = run.titles.filter((t) => t === SAVED).length * FRAME_MS;
    expect(Math.abs(saved - 3000)).toBeLessThanOrEqual(5 * FRAME_MS);
    expectOneShortTurn(run.titles.slice(opened));
  }, TIMEOUT);

  it("drops the completion message when leaving immediately, whether shown or queued", async () => {
    if (runLength === undefined) {
      const reference = await play();
      reference.until(reference.game.onScoreScreen);
      runLength = reference.titles.length;
      restoreGame();
    }
    const shown = await play();
    shown.until(shown.game.onScoreScreen);
    // Render until the completion copy has its turn, then leave before expiry.
    for (let i = 0; i < 250 && shown.titles.at(-1) !== HOME; i++) shown.game.tick();
    expect(document.getElementById("title")!.textContent).toBe(HOME);
    shown.game.press("Enter");
    shown.game.press("Enter");
    shown.game.press("Enter");
    expect(shown.game.onScoreScreen()).toBe(false);
    for (let i = 0; i < 220; i++) shown.game.tick();
    expect(document.getElementById("title")!.textContent).toContain(OPENING_TITLE);

    const queued = await play();
    let asked = false;
    queued.until(() => {
      if (!asked && queued.titles.length >= runLength! - 40) {
        asked = true;
        for (const key of ["p", "n", "p"]) queued.game.press(key);
      }
      return queued.game.onScoreScreen();
    });
    expect(queued.titles.at(-1)).toBe(SAVED);
    // The completion message is queued behind the still active save notice.
    queued.game.press("Enter");
    queued.game.press("Enter");
    queued.game.press("Enter");
    expect(queued.game.onScoreScreen()).toBe(false);
    for (let i = 0; i < 250; i++) queued.game.tick();
    expect(document.getElementById("title")!.textContent).toContain(OPENING_TITLE);
  }, TIMEOUT);
});
