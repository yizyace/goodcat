import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const tag = html.match(/<div\b[^>]*\sid=["']picker-announcement["'][^>]*>/i)?.[0] ?? "";

it("provides one empty, polite and atomic picker status before startup", () => {
  expect(html.match(/\sid=["']picker-announcement["']/gi)).toHaveLength(1);
  expect(tag).toMatch(/\srole=["']status["']/);
  expect(tag).toMatch(/\saria-live=["']polite["']/);
  expect(tag).toMatch(/\saria-atomic=["']true["']/);
  expect(tag).not.toMatch(/\s(?:hidden|aria-hidden|inert)\b/i);
  const startup = html.search(/<script\b[^>]*type=["']module["']/);
  expect(startup).toBeGreaterThan(0);
  expect(html.slice(0, startup)).toContain(tag + "</div>");
});

it("clips the picker status outside normal layout while keeping it accessible", () => {
  const rules = [...html.matchAll(/#picker-announcement\s*\{([^}]*)\}/g)];
  const css = rules.map(match => match[1]).join("\n");
  expect(css).toMatch(/position:\s*absolute\s*;/);
  expect(css).toMatch(/\bwidth:\s*1px\s*;/);
  expect(css).toMatch(/\bheight:\s*1px\s*;/);
  expect(css).toMatch(/overflow:\s*hidden\s*;/);
  expect(css).toMatch(/clip-path:\s*inset\(50%\)/);
  expect(css + tag).not.toMatch(/display\s*:\s*none|visibility\s*:\s*hidden/i);
});
