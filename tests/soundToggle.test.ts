import { describe, expect, it } from "vitest";
import { shouldToggleMute } from "../src/soundPreference";

describe("shouldToggleMute", () => {
  it("toggles on a fresh m or M press", () => {
    expect(shouldToggleMute("m", false, false)).toBe(true);
    expect(shouldToggleMute("M", false, false)).toBe(true);
  });

  it("ignores auto-repeat", () => {
    expect(shouldToggleMute("m", true, false)).toBe(false);
    expect(shouldToggleMute("M", true, false)).toBe(false);
  });

  it("ignores M while editing text such as high-score initials or editable targets", () => {
    expect(shouldToggleMute("m", false, true)).toBe(false);
    expect(shouldToggleMute("M", false, true)).toBe(false);
    expect(shouldToggleMute("m", true, true)).toBe(false);
  });

  it.each(["p", "P", "Enter", " ", "Escape", "ArrowLeft", "w", "mm", "", "Meta"])(
    "ignores other key %j",
    (k) => {
      expect(shouldToggleMute(k, false, false)).toBe(false);
    },
  );
});
