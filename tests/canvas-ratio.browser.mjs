import assert from "node:assert/strict";
import test from "node:test";
import { probeGame } from "./browser-harness.mjs";

test("Resizing should preserve the aspect ratio of the city in a tall viewport.", async () => {
  const actual = await probeGame(async () => {
    const game = await import("/src/main.ts");
    const frame = document.body.appendChild(document.createElement("iframe"));
    frame.width = "300";
    frame.height = "700";
    await new Promise(resolve => { frame.onload = resolve; frame.src = "/"; });
    const el = frame.contentDocument.querySelector("canvas");
    return [el.clientWidth, el.clientHeight];
  });
  assert.deepEqual(actual, [300, 200]);
});
