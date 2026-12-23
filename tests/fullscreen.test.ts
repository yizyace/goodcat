import { expect, it, vi } from "vitest";
import { setupFullscreen } from "../src/fullscreen";

function fixture(enabled = true) {
  const requestFullscreen = vi.fn(async () => {});
  const exitFullscreen = vi.fn(async () => {});
  const events = new EventTarget();
  const host = {
    fullscreenEnabled: enabled,
    fullscreenElement: null as Element | null,
    documentElement: { requestFullscreen },
    exitFullscreen,
    addEventListener: events.addEventListener.bind(events),
  };
  const button = Object.assign(new EventTarget(), { hidden: true, textContent: "" }) as HTMLButtonElement;
  setupFullscreen(host, button, vi.fn());
  function change(active: boolean) {
    host.fullscreenElement = active ? host.documentElement as Element : null;
    events.dispatchEvent(new Event("fullscreenchange"));
  }
  const click = () => button.dispatchEvent(new Event("click"));
  return { button, click, change, requestFullscreen, exitFullscreen };
}

it("hides the action when the host disallows fullscreen", () => {
  const f = fixture(false);
  expect(f.button.hidden).toBe(true);
  f.click();
  expect(f.requestFullscreen).not.toHaveBeenCalled();
});

it("tracks browser entry, external exit, re-entry and button exit", async () => {
  const f = fixture();
  expect(f.button.hidden).toBe(false);
  expect(f.button.textContent).toBe("Full screen");
  f.click();
  await Promise.resolve();
  expect(f.requestFullscreen).toHaveBeenCalledOnce();
  expect(f.button.textContent).toBe("Full screen");
  f.change(true);
  expect(f.button.textContent).toBe("Exit full screen");
  f.change(false);
  expect(f.button.textContent).toBe("Full screen");
  f.click();
  expect(f.requestFullscreen).toHaveBeenCalledTimes(2);
  f.change(true);
  await Promise.resolve();
  f.click();
  expect(f.exitFullscreen).toHaveBeenCalledOnce();
  f.change(false);
  expect(f.button.textContent).toBe("Full screen");
});

it.each([false, true])("ignores taps before and after change while pending (active=%s)", async active => {
  const f = fixture();
  f.change(active);
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  const action = active ? f.exitFullscreen : f.requestFullscreen;
  const reverse = active ? f.requestFullscreen : f.exitFullscreen;
  action.mockReturnValueOnce(pending);
  f.click();
  f.click();
  f.change(!active);
  f.click();
  expect(action).toHaveBeenCalledOnce();
  expect(reverse).not.toHaveBeenCalled();
  finish();
  await pending;
  f.click();
  expect(reverse).toHaveBeenCalledOnce();
});

it.each([false, true])("allows retry after denial (active=%s)", async active => {
  const f = fixture();
  f.change(active);
  const action = active ? f.exitFullscreen : f.requestFullscreen;
  action.mockRejectedValueOnce(new Error("denied"));
  f.click();
  await Promise.resolve();
  expect(f.button.textContent).toBe(active ? "Exit full screen" : "Full screen");
  f.click();
  expect(action).toHaveBeenCalledTimes(2);
});
