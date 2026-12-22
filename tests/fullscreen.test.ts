import { describe, expect, it, vi } from "vitest";
import { createFullscreenController, type FullscreenHost, type FullscreenState } from "../src/fullscreen";

type Deferred = { promise: Promise<void>; resolve(): void; reject(reason: unknown): void };

function deferred(): Deferred {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<void>((yes, no) => { resolve = () => yes(); reject = no; });
  return { promise, resolve, reject };
}

// The smallest stand-in for the parts of `document` the controller may use.
// Nothing here changes fullscreen state on its own: each test does that.
function fakeHost(options: { active?: boolean } = {}) {
  const listeners = new Set<() => void>();
  const requests: Deferred[] = [];
  const exits: Deferred[] = [];
  const requestReceivers: unknown[] = [];
  const exitReceivers: unknown[] = [];

  const requestFullscreen = vi.fn(function (this: unknown): Promise<void> {
    requestReceivers.push(this);
    const next = deferred();
    requests.push(next);
    return next.promise;
  });
  const exitFullscreen = vi.fn(function (this: unknown): Promise<void> {
    exitReceivers.push(this);
    const next = deferred();
    exits.push(next);
    return next.promise;
  });
  const root: { requestFullscreen?: () => Promise<void> } = { requestFullscreen };
  const host = {
    fullscreenEnabled: true as boolean | undefined,
    fullscreenElement: (options.active ? root : null) as object | null | undefined,
    documentElement: root,
    exitFullscreen: exitFullscreen as (() => Promise<void>) | undefined,
    addEventListener(type: "fullscreenchange", listener: () => void) {
      if (type === "fullscreenchange") listeners.add(listener);
    },
    removeEventListener(type: "fullscreenchange", listener: () => void) {
      if (type === "fullscreenchange") listeners.delete(listener);
    },
  } satisfies FullscreenHost;

  return {
    host, root, listeners, requests, exits, requestReceivers, exitReceivers,
    requestFullscreen, exitFullscreen,
    change(element: object | null) {
      host.fullscreenElement = element;
      for (const listener of [...listeners]) listener();
    },
  };
}

function start(fake: ReturnType<typeof fakeHost>) {
  const snapshots: FullscreenState[] = [];
  const controller = createFullscreenController(fake.host, state => snapshots.push({ ...state }));
  return { controller, snapshots, latest: () => snapshots[snapshots.length - 1] };
}

const windowed: FullscreenState = { supported: true, active: false, pending: false, label: "Full screen" };
const full: FullscreenState = { supported: true, active: true, pending: false, label: "Exit full screen" };

describe("fullscreen capability and initial state", () => {
  it("renders synchronously and listens for changes", () => {
    const fake = fakeHost();
    const { snapshots } = start(fake);

    expect(snapshots).toEqual([windowed]);
    expect(fake.listeners.size).toBe(1);
    expect(fake.requestFullscreen).not.toHaveBeenCalled();
    expect(fake.exitFullscreen).not.toHaveBeenCalled();
  });

  it("reflects a host that is already fullscreen and exits it", async () => {
    const fake = fakeHost({ active: true });
    const { controller, latest } = start(fake);
    expect(latest()).toEqual(full);

    const done = controller.toggle();
    expect(fake.exitFullscreen).toHaveBeenCalledTimes(1);
    expect(fake.requestFullscreen).not.toHaveBeenCalled();
    fake.change(null);
    fake.exits[0].resolve();
    await done;
    expect(latest()).toEqual(windowed);
  });

  const unsupported: [string, (fake: ReturnType<typeof fakeHost>) => void][] = [
    ["the host disallows fullscreen", fake => { fake.host.fullscreenEnabled = false; }],
    ["the enabled flag is missing", fake => { fake.host.fullscreenEnabled = undefined; }],
    ["the current element is missing", fake => { fake.host.fullscreenElement = undefined; }],
    ["the request method is missing", fake => { delete fake.root.requestFullscreen; }],
    ["the exit method is missing", fake => { fake.host.exitFullscreen = undefined; }],
  ];

  it.each(unsupported)("is unsupported and makes no calls when %s", async (_name, disable) => {
    const fake = fakeHost();
    disable(fake);
    const { controller, latest } = start(fake);

    expect(latest()).toEqual({ supported: false, active: false, pending: false, label: "Full screen" });
    await expect(controller.toggle()).resolves.toBeUndefined();
    expect(fake.requestFullscreen).not.toHaveBeenCalled();
    expect(fake.exitFullscreen).not.toHaveBeenCalled();
  });

  it("leaves another element's fullscreen session alone", async () => {
    const fake = fakeHost();
    const { controller, latest } = start(fake);
    fake.change({});

    expect(latest()).toEqual(windowed);
    await controller.toggle();
    expect(fake.requestFullscreen).not.toHaveBeenCalled();
    expect(fake.exitFullscreen).not.toHaveBeenCalled();
  });
});

describe("entering and leaving fullscreen", () => {
  it("enters and exits once each, on the correct receivers, within the activation", async () => {
    const fake = fakeHost();
    const { controller, latest } = start(fake);

    const entering = controller.toggle();
    // Asserted before any await: the browser requires the original user gesture.
    expect(fake.requestFullscreen).toHaveBeenCalledTimes(1);
    expect(fake.requestReceivers).toEqual([fake.root]);
    expect(latest()).toEqual({ ...windowed, pending: true });

    fake.change(fake.root);
    expect(latest()).toEqual({ ...full, pending: true });
    fake.requests[0].resolve();
    await expect(entering).resolves.toBeUndefined();
    expect(latest()).toEqual(full);

    const exiting = controller.toggle();
    expect(fake.exitFullscreen).toHaveBeenCalledTimes(1);
    expect(fake.exitReceivers).toEqual([fake.host]);
    expect(latest()).toEqual({ ...full, pending: true });
    fake.change(null);
    expect(latest()).toEqual({ ...windowed, pending: true });
    fake.exits[0].resolve();
    await expect(exiting).resolves.toBeUndefined();
    expect(latest()).toEqual(windowed);
    expect(fake.requestFullscreen).toHaveBeenCalledTimes(1);
  });

  it("follows an external exit without calling the API, then enters again", async () => {
    const fake = fakeHost();
    const { controller, latest } = start(fake);
    const entering = controller.toggle();
    fake.change(fake.root);
    fake.requests[0].resolve();
    await entering;

    fake.change(null);
    expect(latest()).toEqual(windowed);
    expect(fake.exitFullscreen).not.toHaveBeenCalled();

    const again = controller.toggle();
    expect(fake.requestFullscreen).toHaveBeenCalledTimes(2);
    fake.change(fake.root);
    fake.requests[1].resolve();
    await again;
    expect(latest()).toEqual(full);
  });

  it("does not claim fullscreen just because the request resolved", async () => {
    const fake = fakeHost();
    const { controller, latest } = start(fake);
    const done = controller.toggle();
    fake.requests[0].resolve();
    await done;

    expect(latest()).toEqual(windowed);
  });

  it("reads the actual element on settlement when no change event arrived", async () => {
    const fake = fakeHost();
    const { controller, latest } = start(fake);
    const entering = controller.toggle();
    fake.host.fullscreenElement = fake.root;
    fake.requests[0].resolve();
    await entering;
    expect(latest()).toEqual(full);

    const exiting = controller.toggle();
    fake.host.fullscreenElement = null;
    fake.exits[0].resolve();
    await exiting;
    expect(latest()).toEqual(windowed);

    fake.change(fake.root);
    expect(latest()).toEqual(full);
  });

  it("re-reads the host on activation even without a change event", async () => {
    const fake = fakeHost();
    const { controller } = start(fake);
    fake.host.fullscreenElement = fake.root;

    const done = controller.toggle();
    expect(fake.exitFullscreen).toHaveBeenCalledTimes(1);
    expect(fake.requestFullscreen).not.toHaveBeenCalled();
    fake.exits[0].resolve();
    await done;
  });
});

describe("repeated activation while a transition is pending", () => {
  it.each(["entry", "exit"] as const)("ignores extra taps during %s, before and after the change event", async direction => {
    const fake = fakeHost({ active: direction === "exit" });
    const { controller, latest } = start(fake);
    const started = direction === "entry" ? fake.requestFullscreen : fake.exitFullscreen;
    const opposite = direction === "entry" ? fake.exitFullscreen : fake.requestFullscreen;

    const first = controller.toggle();
    await expect(controller.toggle()).resolves.toBeUndefined();
    await controller.toggle();
    expect(started).toHaveBeenCalledTimes(1);

    fake.change(direction === "entry" ? fake.root : null);
    await controller.toggle();
    expect(started).toHaveBeenCalledTimes(1);
    expect(opposite).not.toHaveBeenCalled();
    expect(latest()?.pending).toBe(true);

    (direction === "entry" ? fake.requests : fake.exits)[0].resolve();
    await first;
    // Ignored taps are not queued.
    expect(started).toHaveBeenCalledTimes(1);
    expect(opposite).not.toHaveBeenCalled();
    expect(latest()).toEqual(direction === "entry" ? full : windowed);
  });
});

describe("failures", () => {
  it.each(["entry", "exit"] as const)("handles a rejected %s and allows a successful retry", async direction => {
    const entry = direction === "entry";
    const before = entry ? windowed : full;
    const after = entry ? full : windowed;
    const fake = fakeHost({ active: !entry });
    const { controller, latest } = start(fake);
    const operations = entry ? fake.requests : fake.exits;

    const failed = controller.toggle();
    operations[0].reject(new TypeError("Permissions check failed"));
    await expect(failed).resolves.toBeUndefined();
    expect(latest()).toEqual(before);

    const retry = controller.toggle();
    expect(operations).toHaveLength(2);
    fake.change(entry ? fake.root : null);
    operations[1].resolve();
    await retry;
    expect(latest()).toEqual(after);
  });

  it.each(["entry", "exit"] as const)("handles a synchronous throw on %s and allows retry", async direction => {
    const entry = direction === "entry";
    const fake = fakeHost({ active: !entry });
    const { controller, latest } = start(fake);
    const operation = entry ? fake.requestFullscreen : fake.exitFullscreen;
    operation.mockImplementationOnce(() => { throw new Error("blocked"); });

    await expect(controller.toggle()).resolves.toBeUndefined();
    expect(latest()).toEqual(entry ? windowed : full);

    const retry = controller.toggle();
    expect(operation).toHaveBeenCalledTimes(2);
    (entry ? fake.requests : fake.exits)[0].resolve();
    await retry;
  });

  it("reports the actual state if a request rejects after the page became fullscreen", async () => {
    const fake = fakeHost();
    const { controller, latest } = start(fake);
    const done = controller.toggle();
    fake.change(fake.root);
    fake.requests[0].reject(new Error("late failure"));
    await done;

    expect(latest()).toEqual(full);
  });
});

describe("dispose", () => {
  it("removes the listener and stops later renders and calls", async () => {
    const fake = fakeHost();
    const { controller, snapshots } = start(fake);
    controller.dispose();

    expect(fake.listeners.size).toBe(0);
    fake.change(fake.root);
    await controller.toggle();
    expect(snapshots).toEqual([windowed]);
    expect(fake.requestFullscreen).not.toHaveBeenCalled();
    expect(fake.exitFullscreen).not.toHaveBeenCalled();
  });

  it.each(["resolve", "reject"] as const)("does not render when an in-flight request later does %s", async outcome => {
    const fake = fakeHost();
    const { controller, snapshots } = start(fake);
    const done = controller.toggle();
    controller.dispose();
    const rendered = snapshots.length;

    if (outcome === "resolve") fake.requests[0].resolve();
    else fake.requests[0].reject(new Error("after dispose"));
    await expect(done).resolves.toBeUndefined();
    expect(snapshots).toHaveLength(rendered);
  });
});
