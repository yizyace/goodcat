export function installTitleControl(app: HTMLElement, sound: HTMLElement) {
  app.setAttribute("role", "region");
  app.setAttribute("aria-label", document.title);
  const controls = document.createElement("div");
  controls.className = "title-controls";
  const button = document.createElement("button");
  button.type = "button";
  let visible = true;
  function update() {
    button.textContent = visible ? "Hide title" : "Show title";
  }
  update();
  button.addEventListener("click", event => {
    visible = !visible;
    update();
    if (event.detail > 0) button.blur();
  });
  // Let native keyboard activation run without triggering game actions.
  for (const type of ["keydown", "keyup"] as const) {
    button.addEventListener(type, event => {
      if (event.key === " " || event.key === "Enter") event.stopPropagation();
    });
  }
  sound.before(controls);
  controls.append(button, sound);
  return (feedback: string) => feedback || (visible ? "Super Kitties 🦸‍♀️" : "");
}
