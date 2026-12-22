import { describe, expect, it } from "vitest";
import { readinessLabel } from "../src/readiness";

describe("readinessLabel", () => {
  it("starts solo selection with no confirmations", () => {
    expect(readinessLabel(1, 0)).toBe("PLAYER 1 to pick · 0 of 1 confirmed");
  });

  it("tracks confirmations as players advance and backtrack", () => {
    expect(readinessLabel(2, 0)).toBe("PLAYER 1 to pick · 0 of 2 confirmed");
    expect(readinessLabel(2, 1)).toBe("PLAYER 2 to pick · 1 of 2 confirmed");
    expect(readinessLabel(2, 0)).toBe("PLAYER 1 to pick · 0 of 2 confirmed");
    expect(readinessLabel(2, 1)).toBe("PLAYER 2 to pick · 1 of 2 confirmed");
  });
});
