import { afterEach, expect, it, vi } from "vitest";
import { installTitleControl } from "../src/titleControl";

afterEach(() => vi.unstubAllGlobals());

function setup() {
  const app = { setAttribute: vi.fn() };
  const button = Object.assign(new EventTarget(), { type: "", textContent: "" });
  const controls = { append: vi.fn() };
  const title = "Super Kitties — Kitty Rescue!";
  vi.stubGlobal("document", {
    title,
    createElement: (tag: string) => ({ button, div: controls })[tag],
  });
  const sound = { before: vi.fn() };
  const read = installTitleControl(app as unknown as HTMLElement, sound as unknown as HTMLElement);
  expect(controls.append).toHaveBeenCalledWith(button, sound);
  expect(button.type).toBe("button");
  return { read, button, app, title };
}

it("starts visible and keeps the game named through repeated hide and restore", () => {
  const { read, button, app, title } = setup();
  for (const visible of [true, false, true, false, true]) {
    expect(read("")).toBe(visible ? "Super Kitties 🦸‍♀️" : "");
    expect(read("High Contrast On")).toBe("High Contrast On");
    expect(button.textContent).toBe(visible ? "Hide title" : "Show title");
    expect(app.setAttribute.mock.calls).toEqual([["role", "region"], ["aria-label", title]]);
    button.dispatchEvent(new Event("click"));
  }
});

it("isolates button activation from game shortcuts without cancelling native input", () => {
  const { button } = setup();
  for (const type of ["keydown", "keyup"]) {
    for (const key of [" ", "Enter", "ArrowLeft"]) {
      const event = Object.assign(new Event(type, { cancelable: true }), { key });
      const stop = vi.spyOn(event, "stopPropagation");
      button.dispatchEvent(event);
      expect(stop).toHaveBeenCalledTimes(key === "ArrowLeft" ? 0 : 1);
      expect(event.defaultPrevented).toBe(false);
    }
  }
});
