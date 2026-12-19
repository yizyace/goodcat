import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createServer } from "vite";

const game = fileURLToPath(new URL("../src/main.ts", import.meta.url));

export async function withGame(run) {
  const server = await createServer({
    server: { host: "127.0.0.1", port: 0, hmr: false },
    plugins: [{
      name: "expose-scoring-for-tests",
      enforce: "pre",
      transform(code, id) {
        if (id === game) {
          return code + "\nexport { pointsForKitten, pointsForBoss };\n";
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
      await run(page);
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
}
