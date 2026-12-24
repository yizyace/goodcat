import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AFTERNOON_GREETING,
  EVENING_GREETING,
  getTitleGreeting,
  LINE_INK,
  MORNING_GREETING,
  TITLE_GREETING_Y,
} from "../src/extras/titleGreeting";

const MORNING = "Rise and purr!";
const AFTERNOON = "Paws up, it is playtime!";
const EVENING = "One more rescue before bed?";

// Morning 5..11, afternoon 12..17, evening and night 18..23 and 0..4.
const expected = (hour: number): string =>
  hour >= 5 && hour < 12 ? MORNING : hour >= 12 && hour < 18 ? AFTERNOON : EVENING;

afterEach(() => vi.useRealTimers());

describe("title greeting", () => {
  it("uses the planned wording, row and ink", () => {
    expect(MORNING_GREETING).toBe(MORNING);
    expect(AFTERNOON_GREETING).toBe(AFTERNOON);
    expect(EVENING_GREETING).toBe(EVENING);
    expect(TITLE_GREETING_Y).toBe(196);
    expect(LINE_INK).toBe("#ffdc75");
  });

  it.each([
    [4, EVENING],
    [5, MORNING],
    [11, MORNING],
    [12, AFTERNOON],
    [17, AFTERNOON],
    [18, EVENING],
    [23, EVENING],
    [0, EVENING],
  ])("greets boundary hour %i with %j", (hour, line) => {
    expect(getTitleGreeting(hour)).toBe(line);
  });

  it.each(Array.from({ length: 24 }, (_, hour) => hour))("returns exactly one planned line at hour %i", (hour) => {
    expect(getTitleGreeting(hour)).toBe(expected(hour));
  });

  it("follows the supplied hour, not the device clock", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1, 2, 0));
    expect(getTitleGreeting(8)).toBe(MORNING);
    expect(getTitleGreeting(14)).toBe(AFTERNOON);
    vi.setSystemTime(new Date(2026, 0, 1, 14, 0));
    expect(getTitleGreeting(8)).toBe(MORNING);
    expect(getTitleGreeting(20)).toBe(EVENING);
  });

  it.each([
    [4, 59, EVENING],
    [5, 0, MORNING],
    [11, 59, MORNING],
    [12, 0, AFTERNOON],
    [17, 59, AFTERNOON],
    [18, 0, EVENING],
  ])("greets a local device time of %i:%i with %j", (hours, minutes, line) => {
    expect(getTitleGreeting(new Date(2026, 5, 15, hours, minutes).getHours())).toBe(line);
  });
});
