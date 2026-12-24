// Invalid saved initials, seen on the real score-entry screen: two complete
// games. Missing values and two more invalid ones are in liveScoreReset.test.ts.
import { afterEach, describe, expect, it } from "vitest";
import { boot, HERO_KEY, restoreGame } from "./realGame";

afterEach(restoreGame);

describe("invalid saved initials", () => {
  it.each(["AB", "A1C"])("start at AAA when unsaved keys read %j", async (unsaved) => {
    const game = await boot({ [HERO_KEY]: "luna" }, unsaved);
    game.start();
    game.finishRun();
    expect(game.initials()).toBe("AAA");
  }, 60_000);
});
