// Run from the project root with node tests/bossFlow.mjs (set CHROME_PATH on Linux).
import { build } from "vite";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

// Bundled in main's lexical scope only for this test. Place actors to force
// contact, leaving collision, shield, clock, input and rendering code intact.
function scenario() {
  const el = id => document.getElementById(id);
  const check = (ok, message) => { if (!ok) throw new Error(message); };
  const tick = (ms = 0) => {
    const end = wall + ms;
    while (timers.length && timers[0].at <= end) {
      const timer = timers.shift();
      wall = timer.at;
      timer.callback();
    }
    frame(wall = end);
  };
  function press(key) {
    window.dispatchEvent(new KeyboardEvent("keydown", { key }));
    tick();
    window.dispatchEvent(new KeyboardEvent("keyup", { key }));
  }
  function absent(screen) {
    check(state === screen && !el("boss-status").getClientRects().length, state + " expected hidden on " + screen);
  }
  function status(expected) {
    const nodes = document.querySelectorAll('[role="status"][aria-label="Boss status"]');
    check(nodes.length === 1 && nodes[0].getClientRects().length && nodes[0].textContent === "Boss hits " + expected,
      state + " expected " + expected + " got " + el("boss-status").textContent);
  }
  function layout() {
    const box = id => el(id).getBoundingClientRect();
    const band = box("kitten-counts");
    const game = box("game");
    for (const id of ["rescue-counts", "boss-status"]) {
      const r = box(id);
      check(r.width && r.height && r.left >= 0 && r.right <= innerWidth && r.top >= 0 &&
        r.bottom <= innerHeight && parseFloat(getComputedStyle(el(id)).fontSize) >= 13 &&
        el(id).scrollWidth <= el(id).clientWidth, id + " clipped or too small");
    }
    check(band.bottom <= game.top && game.height > 0 && game.bottom <= innerHeight, "canvas overlap");
    for (const id of ["hud", "sound-indicator", "small-title", "small-status", "help"]) {
      const r = box(id);
      check(!r.height || r.bottom <= band.top || r.top >= band.bottom, id + " overlaps totals");
    }
  }
  function contact(i) {
    Object.assign(boss, { x: players[i].x, y: players[i].y });
    tick();
    Object.assign(boss, { x: 80, y: 80 });
  }
  tick();
  absent("mode-select");
  if (!lowFlash.enabled) press("f");
  check(lowFlash.enabled, "Low Flash");
  press(String(count));
  press(" ");
  absent("character-select");
  for (let i = 0; i < count; i++) {
    absent("character-select");
    press("Enter");
  }
  check(players.length === count, "player count");
  status("0/3 · Ready");
  check(el("rescue-counts").textContent === "Rescued: 0 · Remaining: 6", "initial totals");
  layout();
  const starts = players.map(p => p.x);
  press("ArrowRight");
  check(players[0].x > starts[0], "P1 arrows");
  if (count === 2) {
    check(players[1].x === starts[1], "P2 moved with arrows");
    press("a");
    check(players[1].x < starts[1], "P2 WASD");
  }
  for (const hit of [1, 2]) {
    contact((hit - 1) % count);
    for (let s = 5; s >= 1; s--) {
      const cue = hit + "/3 · Shielded " + s + (s === 1 ? " second" : " seconds");
      status(cue);
      layout();
      if (s === 5) contact(count - 1);
      if (s === 4) {
        tick(300);
        press("p");
        tick(6200);
        status(cue);
        layout();
        press("c");
        for (const digit of [3, 2, 1]) {
          check(pauseCountdown === digit, "resume digit " + digit);
          status(cue);
          tick(1000);
        }
        check(!pauseController.paused, "resume");
        tick(699);
      } else tick(999);
      status(cue);
      tick(1);
    }
    status(hit + "/3 · Ready");
  }
  contact(0);
  status("3/3 · Caught");
  check(state === "playing" && kittens.some(k => !k.saved), "early level end");
  function rescueRemaining() {
    for (const k of kittens) {
      if (k.saved) continue;
      check(state === "playing", "ended before final kitten");
      Object.assign(players[0], { x: k.x, y: k.y });
      tick();
      check(k.saved, "missed kitten on level " + level);
    }
    tick();
  }
  function nextLevel(expected) {
    absent("intermission");
    tick(2499);
    absent("intermission");
    tick(1);
    check(level === expected && state === "playing", "expected level " + expected);
    status("0/3 · Ready");
  }
  rescueRemaining();
  check(el("rescue-counts").textContent === "Rescued: 6 · Remaining: 0", "final totals");
  nextLevel(2);
  contact(0);
  status("1/3 · Shielded 5 seconds");
  press("p");
  press("r");
  press("Enter");
  check(level === 1 && pauseController.paused, "restart");
  status("0/3 · Ready");
  press("c");
  tick(3000);
  check(!pauseController.paused, "resume after restart");
  status("0/3 · Ready");
  press("p");
  press("t");
  press("Enter");
  absent("mode-select");
  press(String(count));
  press(" ");
  for (let i = 0; i < count; i++) press("Enter");
  status("0/3 · Ready");
  for (let n = 1; n <= 7; n++) {
    contact(0);
    tick(5000);
    contact(0);
    tick(5000);
    contact(0);
    status("3/3 · Caught");
    rescueRemaining();
    if (n < 7) nextLevel(n + 1);
  }
  tick(1799);
  check(state === "playing", "early score entry");
  tick(1);
  absent("score-entry");
}

const html = readFileSync("index.html", "utf8");

const chrome = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
mkdirSync("tmp", { recursive: true });
const dir = mkdtempSync("tmp/boss-");
try {
  const result = await build({
    configFile: false,
    logLevel: "error",
    plugins: [{
      name: "boss-flow",
      transform(code, id) {
        if (id.endsWith("/src/main.ts")) return code + "\n(" + scenario.toString() + ")()";
      },
    }],
    build: {
      write: false, minify: false,
      rollupOptions: { input: "src/main.ts", output: { format: "iife" } },
    },
  });
  const script = result.output[0].code;
  for (const [width, height] of [[1280, 800], [390, 844], [568, 320]]) {
    for (const count of [1, 2]) {
      if (process.argv[2] && process.argv[2] !== width + "x" + height) continue;
      if (process.argv[3] && Number(process.argv[3]) !== count) continue;
      const child = html.replace(/<script type="module".*?<\/script>/, () => `<script>
        let wall = 1000, count = ${count}, seed = 6;
        Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        const timers = [];
        window.setTimeout = (callback, delay = 0) => {
          timers.push({ callback, at: wall + delay });
          timers.sort((a, b) => a.at - b.at);
        };
        performance.now = () => wall;
        window.requestAnimationFrame = () => 0;
        localStorage.clear();
        try {
          ${script}
          parent.document.title = "PASS";
        } catch (e) { parent.document.title = e.message; }
      </script>`);
      const path = dir + "/test.html";
      writeFileSync(path, `<iframe width="${width}" height="${height}" srcdoc="${child.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"></iframe>`);
      const dom = execFileSync(chrome, ["--headless", "--disable-gpu", "--no-first-run",
        "--user-data-dir=" + process.cwd() + "/" + dir + "/profile", "--dump-dom", pathToFileURL(path).href],
        { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 4000000 });
      const label = width + "x" + height + " " + count + "P";
      assert.equal(dom.match(/<title>(.*?)<\/title>/)?.[1], "PASS", label);
      console.log(label, "passed");
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
