import assert from "node:assert/strict";
import test from "node:test";
import { withGame } from "./browser-harness.mjs";
import { cases } from "./scoring-cases.mjs";

test("scoring in the running game", async (t) => {
  await withGame(async (page) => {
    for (const [name, fn, subject, now, expected] of cases) {
      await t.test(name, async () => {
        const actual = await page.evaluate(async ([fn, subject, now]) => {
          const game = await import("/src/main.ts");
          return game[fn](subject, now);
        }, [fn, subject, now]);
        assert.equal(actual, expected);
      });
    }
  });
});
