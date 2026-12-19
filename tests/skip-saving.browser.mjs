import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Players can leave the initials screen with Escape without persisting a score.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    game.beginScoreEntry();
    game.press("Escape");
    return [game.state, game.scoreEntry, game.loadScoreboard().p1.length];
  });
  assert.deepEqual(actual, ["mode-select", null, 0]);
});
