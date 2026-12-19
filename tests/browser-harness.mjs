import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";

const game = fileURLToPath(new URL("../src/main.ts", import.meta.url));

export async function withGame(run) {
  const server = await createServer({
    server: { host: "127.0.0.1", port: 0, hmr: false },
    plugins: [{
      name: "expose-game-for-tests",
      enforce: "pre",
      transform(code, id) {
        if (id === game) {
          return code + `
            export {
              pointsForKitten, pointsForBoss, score, awardPoints, state, mode,
              modeSelectIdx, charSelectIdx, charSelectingPlayer, keys, justPressed,
              players, inputForControls, ARROW_CONTROLS, WASD_CONTROLS, update,
              powerUpCap, powerUpIntervalMs, powerUps, particles, floatingScores,
              level, isNight, advanceLevel, boss, bossCurrentSpeed, tryHitBoss,
              kittens, catchKitten, checkLevelComplete, moveWithCollision, isBlocked,
              beginScoreEntry, scoreEntry, submitScore, loadScoreboard, saveScoreboard,
              topScoreFor, SCOREBOARD_KEY, themeMusic, alphaHex, rotateLetter,
            };
            export function press(...inputs) {
              for (const key of inputs) {
                window.dispatchEvent(new KeyboardEvent("keydown", { key }));
                update();
                window.dispatchEvent(new KeyboardEvent("keyup", { key }));
              }
            }
          `;
        }
      },
    }],
  });

  try {
    await server.listen();
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.goto(server.resolvedUrls.local[0]);
      return await run(page);
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
}

// Run the whole assertion probe in one frame. A scheduled frame between
// key events would move the players before the test could inspect them.
export function probeGame(probe) {
  return withGame(async (page) => {
    return await page.evaluate(probe);
  });
}
