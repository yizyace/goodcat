import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Help text should stay within a narrow viewport and leave the score visible.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    const frame = document.body.appendChild(document.createElement("iframe"));
    frame.width = "320";
    frame.height = "480";
    await new Promise(resolve => { frame.onload = resolve; frame.src = "/"; });
    const el = frame.contentDocument.querySelector("#help");
    return [el.offsetWidth > 220, el.scrollWidth <= el.clientWidth, el.offsetHeight < 74];
  });
  assert.deepEqual(actual, [true, true, true]);
});
