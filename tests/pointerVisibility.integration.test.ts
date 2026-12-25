// Boots the real game page and drives it with keys, mouse movement and time.
//
// The quiet period is "about two seconds", so the pointer is checked well before
// and shortly after it rather than at the exact millisecond.
import { afterEach, describe, expect, it } from "vitest";
import { boot, restoreGame, type Game } from "./pointerVisibilityHarness";

afterEach(restoreGame);

const BEFORE = 1800;
const AFTER = 300;

const hidden = (game: Game) => game.cursor() === "none";

/** The pointer stays up for the quiet period, then goes. */
function expectFreshPeriod(game: Game) {
  expect(hidden(game), "visible at first").toBe(false);
  game.wait(BEFORE);
  expect(hidden(game), "still visible before two seconds").toBe(false);
  game.wait(AFTER);
  expect(hidden(game), "hidden after two seconds").toBe(true);
}

/** Visible now, still visible much later, and after a mouse movement. */
function expectStaysVisible(game: Game) {
  expect(hidden(game), "visible on arrival").toBe(false);
  game.wait(5000);
  expect(hidden(game), "visible after a long quiet time").toBe(false);
  game.moveMouse();
  game.wait(5000);
  expect(hidden(game), "visible long after a movement").toBe(false);
}

async function playing(players: "1" | "2" = "1") {
  const game = await boot();
  game.press(players);
  game.press("Enter");
  game.press("Enter");
  if (players === "2") game.press("Enter");
  return game;
}

/** A level under way with the pointer already hidden. */
async function playingHidden() {
  const game = await playing();
  game.wait(BEFORE + AFTER);
  expect(hidden(game), "hidden before leaving play").toBe(true);
  return game;
}

describe("pointer during active play", () => {
  it.each(["1", "2"] as const)("is visible at first, then hides (%s player)", async (players) => {
    expectFreshPeriod(await playing(players));
  });

  it("starts a fresh period when play begins after a long wait on the menus", async () => {
    const game = await boot();
    game.wait(5000);
    game.press("1");
    game.wait(5000);
    game.press("Enter");
    game.press("Enter");
    expectFreshPeriod(game);
  });

  it("shows at once on mouse movement, then hides again, repeatedly", async () => {
    const game = await playingHidden();
    for (let again = 0; again < 2; again++) {
      game.moveMouse();
      expectFreshPeriod(game);
    }
  });

  it("restarts the quiet period with every movement", async () => {
    const game = await playing();
    for (let i = 0; i < 4; i++) {
      game.wait(1500);
      game.moveMouse();
      expect(hidden(game)).toBe(false);
    }
    expectFreshPeriod(game);
  });

  it("is not shown again by keyboard play", async () => {
    const game = await playingHidden();
    game.press("ArrowLeft");
    game.press("ArrowUp");
    expect(hidden(game)).toBe(true);
  });
});

describe("pointer while paused", () => {
  it("shows on P, stays, and hides again only after a fresh period on resume", async () => {
    const game = await playingHidden();
    game.press("p");
    expectStaysVisible(game);
    game.press("p");
    expectFreshPeriod(game);
  });

  it("gives a full period on resume just after a movement made while paused", async () => {
    const game = await playing();
    game.press("p");
    game.wait(3000);
    game.moveMouse();
    game.wait(1500);
    game.press("p");
    expectFreshPeriod(game);
  });

  it("shows when the window loses focus", async () => {
    const game = await playingHidden();
    game.blur();
    expectStaysVisible(game);
    game.press("p");
    expectFreshPeriod(game);
  });

  it("stays visible through the resume countdown, then hides after a fresh period", async () => {
    const game = await playingHidden();
    game.press("p");
    game.press("c");
    game.wait(2500);
    expect(hidden(game), "visible during the countdown").toBe(false);
    game.wait(600);
    expectFreshPeriod(game);
  });

  it("stays visible through the restart and title confirmations", async () => {
    const game = await playingHidden();
    game.press("p");
    for (const key of ["r", "t"]) {
      game.press(key);
      expectStaysVisible(game);
      game.press("Escape");
      expectStaysVisible(game);
    }
    game.press("r");
    game.press("Enter");
    // A restart from pause leaves the new run paused.
    expectStaysVisible(game);
    game.press("p");
    expectFreshPeriod(game);
  });
});

describe("pointer on other screens", () => {
  it("stays visible on the title and hero selection screens", async () => {
    const game = await boot();
    expect(game.onTitle()).toBe(true);
    expectStaysVisible(game);
    game.press("1");
    expectStaysVisible(game);
  });

  it("shows on return to the title and stays through hero selection into the next run", async () => {
    const game = await playingHidden();
    game.press("p");
    game.press("t");
    game.press("Enter");
    expect(game.onTitle()).toBe(true);
    expectStaysVisible(game);
    game.press("1");
    expectStaysVisible(game);
    game.press("Enter");
    game.press("Enter");
    expectFreshPeriod(game);
  });

  it("shows on the score screen, and on the title after it", async () => {
    const game = await playing();
    game.finishRun();
    expectStaysVisible(game);
    // Three letters are confirmed, then the saved score is left.
    for (let i = 0; i < 6 && !game.onTitle(); i++) game.press("Enter");
    expect(game.onTitle()).toBe(true);
    expectStaysVisible(game);
  }, 60_000);
});
