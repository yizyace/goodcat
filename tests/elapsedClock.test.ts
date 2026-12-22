import { afterEach, expect, it, vi } from "vitest";
import { mountClock } from "../src/elapsedClock";

class Control extends EventTarget {
  children: Control[] = [];
  attributes = new Map<string, string>();
  hidden = false;
  textContent = "";
  id = "";
  constructor(readonly tag: string) { super(); }
  append(...nodes: Control[]) { this.children.push(...nodes); }
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  click() { this.dispatchEvent(new Event("click")); }
}

function setup() {
  vi.useFakeTimers();
  vi.stubGlobal("document", { createElement: (tag: string) => new Control(tag) });
  const host = new Control("div");
  let now = 0;
  mountClock(host as unknown as HTMLElement, () => now);
  const [toggle, panel] = host.children;
  return { host, toggle, panel, timer: panel.children[0],
    advance(ms: number, timerMs = ms) {
      now += ms;
      vi.advanceTimersByTime(timerMs);
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("starts hidden and catches up on every reveal", () => {
  const { toggle, panel, timer, advance } = setup();
  expect(toggle.tag).toBe("button");
  expect(toggle.textContent).toBe("Elapsed time");
  expect(toggle.attributes.get("aria-controls")).toBe(panel.id);
  expect(timer.attributes.get("role")).toBe("timer");
  expect(timer.attributes.get("aria-live")).toBe("off");
  expect(panel.hidden).toBe(true);
  expect(toggle.attributes.get("aria-pressed")).toBe("false");
  advance(65000);
  toggle.click();
  expect(panel.hidden).toBe(false);
  expect(toggle.attributes.get("aria-pressed")).toBe("true");
  expect(timer.textContent).toBe("01:05");
  advance(1000);
  expect(timer.textContent).toBe("01:06");
  toggle.click();
  expect(panel.hidden).toBe(true);
  expect(toggle.attributes.get("aria-pressed")).toBe("false");
  expect(vi.getTimerCount()).toBe(0);
  advance(5000);
  toggle.click();
  expect(timer.textContent).toBe("01:11");
  advance(6000000, 1000); // Only one callback after a long suspension.
  expect(timer.textContent).toBe("101:11");
});

it("aligns ticks to page time even when revealed between seconds", () => {
  const { toggle, timer, advance } = setup();
  advance(59999);
  toggle.click();
  expect(timer.textContent).toBe("00:59");
  advance(1);
  expect(timer.textContent).toBe("01:00");
});

it.each(["Enter", " ", "Tab"])("handles %s without cancelling native behavior", key => {
  const { host } = setup();
  const event = Object.assign(new Event("keydown", { cancelable: true }), { key });
  const stop = vi.spyOn(event, "stopPropagation");
  host.dispatchEvent(event);
  expect(stop).toHaveBeenCalledTimes(key === "Tab" ? 0 : 1);
  expect(event.defaultPrevented).toBe(false);
});
