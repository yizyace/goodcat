const toggle = document.getElementById("clock-toggle")!;
const display = document.getElementById("elapsed-time")!;
let tick: ReturnType<typeof setTimeout> | undefined;

function render(): void {
  const elapsed = performance.now();
  const seconds = Math.floor(elapsed / 1000);
  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  display.textContent = minutes + ":" + String(seconds % 60).padStart(2, "0");
  tick = setTimeout(render, Math.ceil(1000 - elapsed % 1000));
}

// Keep native button activation while bypassing the game's window shortcuts.
toggle.addEventListener("keydown", (event) => {
  if (event.key === " " || event.key === "Enter") event.stopPropagation();
});

toggle.addEventListener("click", () => {
  display.hidden = !display.hidden;
  toggle.setAttribute("aria-pressed", String(!display.hidden));
  if (display.hidden) clearTimeout(tick);
  else render();
});

export {};
