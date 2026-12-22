import { mountClock } from "./elapsedClock";
import "./elapsedClock.css";

mountClock(document.getElementById("clock-controls")!);

// Let the game's layout handler remeasure the header when controls wrap.
new ResizeObserver(() => window.dispatchEvent(new Event("resize")))
  .observe(document.getElementById("hud")!);
