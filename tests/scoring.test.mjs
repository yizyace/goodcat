import assert from "node:assert/strict";
import test from "node:test";
import * as scoring from "../src/scoring.ts";
import { cases } from "./scoring-cases.mjs";

for (const [name, fn, subject, now, expected] of cases) {
  test(name, () => {
    assert.equal(scoring[fn](subject, now), expected);
  });
}
