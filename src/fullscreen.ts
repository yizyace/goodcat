type FullscreenHost = Pick<Document, "fullscreenEnabled" | "fullscreenElement" | "exitFullscreen"> & {
  documentElement: Pick<HTMLElement, "requestFullscreen">;
  addEventListener(type: "fullscreenchange", listener: () => void): void;
};

export function setupFullscreen(host: FullscreenHost, button: HTMLButtonElement, layout: () => void): void {
  const root = host.documentElement;
  button.hidden = !host.fullscreenEnabled || typeof root.requestFullscreen !== "function"
    || typeof host.exitFullscreen !== "function";
  if (button.hidden) return;

  function sync(): void {
    button.textContent = host.fullscreenElement ? "Exit full screen" : "Full screen";
    layout();
  }

  let pending = false;
  host.addEventListener("fullscreenchange", sync);
  button.addEventListener("click", async event => {
    if (event.detail > 0) button.blur();
    if (pending) return;
    pending = true;
    try {
      if (host.fullscreenElement) await host.exitFullscreen();
      else await root.requestFullscreen();
    } catch {
      // The browser can deny either transition. Keep the current action available.
    } finally {
      pending = false;
      sync();
    }
  });
  sync();
}
