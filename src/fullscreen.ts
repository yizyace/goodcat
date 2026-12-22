export interface FullscreenHost {
  readonly fullscreenEnabled?: boolean;
  readonly fullscreenElement?: object | null;
  readonly documentElement: { requestFullscreen?: () => Promise<void> };
  exitFullscreen?: () => Promise<void>;
  addEventListener(type: "fullscreenchange", listener: () => void): void;
  removeEventListener(type: "fullscreenchange", listener: () => void): void;
}
export type FullscreenState = Readonly<{
  supported: boolean;
  active: boolean;
  pending: boolean;
  label: "Full screen" | "Exit full screen";
}>;
export function createFullscreenController(host: FullscreenHost, render: (state: FullscreenState) => void): { toggle(): Promise<void>; dispose(): void } {
  let pending = false;
  let disposed = false;
  const snapshot = (): FullscreenState => {
    const supported = host.fullscreenEnabled === true && host.fullscreenElement !== undefined && typeof host.documentElement.requestFullscreen === "function" && typeof host.exitFullscreen === "function";
    const active = host.fullscreenElement === host.documentElement;
    return { supported, active, pending, label: active ? "Exit full screen" : "Full screen" };
  };
  const update = () => { if (!disposed) render(snapshot()); };
  host.addEventListener("fullscreenchange", update);
  update();
  return {
    async toggle() {
      const state = snapshot();
      if (disposed || !state.supported || pending || (host.fullscreenElement !== null && !state.active)) return;
      pending = true; update();
      try {
        const operation = state.active ? host.exitFullscreen!.call(host) : host.documentElement.requestFullscreen!.call(host.documentElement);
        await operation;
      } catch { /* Keep actual host state authoritative and allow retry. */ }
      finally { pending = false; update(); }
    },
    dispose() { if (!disposed) { disposed = true; host.removeEventListener("fullscreenchange", update); } },
  };
}

if (typeof document !== "undefined") {
  const button = document.getElementById("fullscreen-toggle") as HTMLButtonElement | null;
  if (button) {
    const controller = createFullscreenController(document as unknown as FullscreenHost, state => {
      button.hidden = !state.supported;
      button.textContent = state.label;
      button.setAttribute("aria-label", state.label);
      button.title = state.label;
      button.setAttribute("aria-disabled", String(state.pending));
      requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    });
    button.addEventListener("click", event => {
      if (event.detail > 0) button.blur();
      void controller.toggle();
    });
    for (const type of ["keydown", "keyup"] as const) button.addEventListener(type, event => {
      if (event.key === "Enter" || event.key === " ") { event.stopPropagation(); if (type === "keydown" && event.repeat) event.preventDefault(); }
    });
  }
}
