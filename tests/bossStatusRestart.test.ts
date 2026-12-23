import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";

for (const size of ["1280x800"]) {
  test.each([1, 2])("boss flow at " + size + " with %i players", (count) => {
    const output = execFileSync(process.execPath, ["tests/bossFlow.mjs", size, String(count)], {
      encoding: "utf8",
    });
    expect(output).toContain(size + " " + count + "P passed");
  }, 60000);
}
