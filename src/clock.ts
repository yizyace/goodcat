const toggle = document.getElementById("clock-toggle")!;
const display = document.getElementById("elapsed-time")!;
const reset = document.getElementById("clock-reset")!;
let startedAt = 0;
let tick: ReturnType<typeof setTimeout> | undefined;

function render(): void {
  const elapsed = performance.now() - startedAt;
  const seconds = Math.floor(elapsed / 1000);
  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  display.textContent = minutes + ":" + String(seconds % 60).padStart(2, "0");
  tick = setTimeout(render, Math.ceil(1000 - elapsed % 1000));
}

// Keep native button activation while bypassing the game's window shortcuts.
for (const button of [toggle, reset]) {
  button.addEventListener("click", (event) => {
    // Return shortcuts to the game after pointer use, retaining keyboard focus.
    if (event.detail > 0) button.blur();
  });
  button.addEventListener("keydown", (event) => {
    if (event.key === " " || event.key === "Enter") event.stopPropagation();
  });
}

reset.addEventListener("click", () => {
  clearTimeout(tick);
  startedAt = performance.now();
  render();
});

toggle.addEventListener("click", () => {
  display.hidden = !display.hidden;
  reset.hidden = display.hidden;
  toggle.setAttribute("aria-pressed", String(!display.hidden));
  if (display.hidden) clearTimeout(tick);
  else render();
});

export {};
