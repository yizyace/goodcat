import { describe, expect, it, vi } from "vitest";
import {
  HOLD_PAUSE_VIEW_HINT,
  HOLD_PAUSE_VIEW_HINT_FONT_SIZE,
  HOLD_PAUSE_VIEW_HINT_INK,
  HOLD_PAUSE_VIEW_HINT_Y,
  HOLD_PAUSE_VIEW_KEY,
  createHoldPauseView,
  type HoldPauseViewKeyEvent,
} from "../src/extras/holdPauseView";

function press(key: string, extra: Partial<HoldPauseViewKeyEvent> = {}) {
  return { key, preventDefault: vi.fn<() => void>(), ...extra };
}

function heldView() {
  const view = createHoldPauseView();
  view.handleKeyDown(press("e"), true);
  return view;
}

describe("hold pause view hint", () => {
  it("identifies the planned key and how to draw it", () => {
    expect(HOLD_PAUSE_VIEW_KEY).toBe("e");
    expect(HOLD_PAUSE_VIEW_HINT).toBe("E hold to view city");
    expect(HOLD_PAUSE_VIEW_HINT_Y).toBe(552);
    expect(HOLD_PAUSE_VIEW_HINT_INK).toBe("#ffffff");
    expect(HOLD_PAUSE_VIEW_HINT_FONT_SIZE).toBe(16);
  });
});

describe("holding the view key", () => {
  it("starts with the panel showing", () => {
    expect(createHoldPauseView().held).toBe(false);
  });

  // "E" is what Shift or Caps Lock report.
  it.each(["e", "E"])("holds on %s while paused", (key) => {
    const view = createHoldPauseView();
    const event = press(key);
    expect(view.handleKeyDown(event, true)).toBe(true);
    expect(view.held).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledOnce();
  });

  it.each(["n", "p", "c", "r", "t", "o", "l", "Enter", "Escape", " "])("ignores %j", (key) => {
    const view = createHoldPauseView();
    const event = press(key);
    expect(view.handleKeyDown(event, true)).toBe(false);
    expect(view.held).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it.each([
    ["repeat", { repeat: true }],
    ["Ctrl", { ctrlKey: true }],
    ["Cmd", { metaKey: true }],
    ["Alt", { altKey: true }],
  ])("ignores a %s keydown", (_name, extra) => {
    const view = createHoldPauseView();
    const event = press("e", extra);
    expect(view.handleKeyDown(event, true)).toBe(false);
    expect(view.held).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("ignores the key where the view is not available", () => {
    const view = createHoldPauseView();
    const event = press("e");
    expect(view.handleKeyDown(event, false)).toBe(false);
    expect(view.held).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("stays held through auto-repeat and a second keydown", () => {
    const view = heldView();
    view.handleKeyDown(press("e", { repeat: true }), true);
    expect(view.held).toBe(true);
    view.handleKeyDown(press("e"), true);
    expect(view.held).toBe(true);
    view.handleKeyUp({ key: "e" });
    expect(view.held).toBe(false);
  });
});

describe("restoring the panel", () => {
  it.each(["e", "E"])("releases on %s keyup, once", (key) => {
    const view = heldView();
    expect(view.handleKeyUp({ key })).toBe(true);
    expect(view.held).toBe(false);
    expect(view.handleKeyUp({ key })).toBe(false);
    expect(view.held).toBe(false);
  });

  it.each(["n", "p", "Shift", "Control"])("stays held when %s is released", (key) => {
    const view = heldView();
    expect(view.handleKeyUp({ key })).toBe(false);
    expect(view.held).toBe(true);
  });

  it("clears on lost focus and ignores the late keyup", () => {
    const view = heldView();
    view.clear();
    expect(view.held).toBe(false);
    expect(view.handleKeyUp({ key: "e" })).toBe(false);
    expect(view.held).toBe(false);
  });

  it("can be held again after clearing, and clearing twice is safe", () => {
    const view = heldView();
    view.clear();
    view.clear();
    expect(view.handleKeyDown(press("e"), true)).toBe(true);
    expect(view.held).toBe(true);
  });

  it("keeps each controller's state separate", () => {
    heldView();
    expect(createHoldPauseView().held).toBe(false);
  });
});
