import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

it("provides one empty polite status outside the canvas before startup", () => {
  expect(html.match(/\sid=["']picker-announcement["']/g)).toHaveLength(1);
  const markup = html.slice(html.indexOf("</canvas>"), html.indexOf('<script type="module"'));
  const tag = markup.match(/<div\b[^>]*\sid="picker-announcement"[^>]*><\/div>/)?.[0];
  expect(tag).toContain('role="status"');
  expect(tag).toContain('aria-live="polite"');
  expect(tag).toContain('aria-atomic="true"');
  expect(tag).not.toMatch(/\bhidden\b|display\s*:\s*none/i);
});

it("clips the status at all widths while keeping it accessible", () => {
  const css = html.split("<style>")[1].split("</style>")[0];
  const globalStyles = css.split("@media")[0];
  const rule = globalStyles.match(/#picker-announcement\s*\{([^}]*)\}/)?.[1];
  expect(rule).toMatch(/position:\s*absolute/);
  expect(rule).toMatch(/width:\s*1px/);
  expect(rule).toMatch(/height:\s*1px/);
  expect(rule).toMatch(/overflow:\s*hidden/);
  expect(rule).toMatch(/clip-path:\s*inset\(50%\)/);
  expect(css).not.toMatch(/#picker-announcement[^{]*\{[^}]*(display:\s*none|visibility:\s*hidden)/i);
});
