type ResetAdapter = {
  mountReset(panel: HTMLElement, readMs: () => number, refresh: () => void): () => number;
};

const adapters = import.meta.glob<ResetAdapter>("./clock/reset*.ts", { eager: true });

export function mountClock(host: HTMLElement, readMs: () => number = () => performance.now()): void {
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.textContent = "Elapsed time";
  toggle.setAttribute("aria-pressed", "false");
  const panel = document.createElement("span");
  panel.id = "elapsed-panel";
  panel.hidden = true;
  toggle.setAttribute("aria-controls", panel.id);
  const timer = document.createElement("span");
  timer.setAttribute("role", "timer");
  timer.setAttribute("aria-label", "Elapsed time");
  timer.setAttribute("aria-live", "off");
  panel.append(timer);
  host.append(toggle, panel);

  let visible = false;
  let timeout: number | undefined;
  const elapsedMs = adapters["./clock/reset.ts"]?.mountReset(panel, readMs, refresh) ?? readMs;

  function refresh(): void {
    clearTimeout(timeout);
    if (!visible) return;
    const ms = elapsedMs();
    const seconds = Math.floor(ms / 1000);
    timer.textContent = [Math.floor(seconds / 60), seconds % 60]
      .map(n => String(n).padStart(2, "0")).join(":");
    timeout = setTimeout(refresh, 1000 - ms % 1000);
  }

  toggle.addEventListener("click", () => {
    visible = !visible;
    toggle.setAttribute("aria-pressed", String(visible));
    panel.hidden = !visible;
    refresh();
  });
  host.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") event.stopPropagation();
  });
}
