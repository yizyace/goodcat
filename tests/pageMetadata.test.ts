import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const TITLE = "Super Kitties — Kitty Rescue!";
const MAX_DESCRIPTION = 160;

type Attributes = Map<string, string>;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", mdash: "—" };

function decode(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, name: string) => {
    if (name.startsWith("#x") || name.startsWith("#X")) return String.fromCodePoint(parseInt(name.slice(2), 16));
    if (name.startsWith("#")) return String.fromCodePoint(Number(name.slice(1)));
    return ENTITIES[name] ?? match;
  });
}

// Without comments or the contents of scripts and styles, so that
// commented-out or quoted markup never counts as metadata.
function strip(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, "").replace(/(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2\s*>)/gi, "$1$3");
}

function headOf(html: string): string {
  return /<head\b[^>]*>([\s\S]*?)<\/head\s*>/i.exec(html)?.[1] ?? "";
}

// The real page.
const page = strip(readFileSync(new URL("../index.html", import.meta.url), "utf8"));
const head = headOf(page);

function tags(source: string, tag: string): Attributes[] {
  const elements = source.matchAll(new RegExp(`<${tag}(?=[\\s/>])((?:"[^"]*"|'[^']*'|[^'">])*)>`, "gi"));
  return Array.from(elements, ([, body = ""]) => {
    const attributes = body.matchAll(/([^\s"'=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g);
    return new Map(
      Array.from(attributes, ([, name = "", double, single, bare]) => [
        name.toLowerCase(),
        decode(double ?? single ?? bare ?? ""),
      ]),
    );
  });
}

/** Content of the one meta tag in the head with this key; fails on none or duplicates. */
function meta(attribute: "name" | "property", key: string): string {
  const found = tags(page, "meta").filter((tag) => tag.get(attribute)?.toLowerCase() === key);
  expect(found, `<meta ${attribute}="${key}"> in the page`).toHaveLength(1);
  const inHead = tags(head, "meta").filter((tag) => tag.get(attribute)?.toLowerCase() === key);
  expect(inHead, `<meta ${attribute}="${key}"> in <head>`).toHaveLength(1);
  return inHead[0]?.get("content") ?? "";
}

describe("index.html search and Open Graph metadata", () => {
  it("keeps the browser title exactly, as the only title in the head", () => {
    const titles = Array.from(head.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/gi), (m) => decode(m[1] ?? ""));
    expect(titles).toEqual([TITLE]);
  });

  it("has a friendly game description of at most 160 characters", () => {
    const description = meta("name", "description");
    expect(description.trim()).not.toBe("");
    expect(description).toMatch(/kitt(y|ies|en)/i);
    expect(description.length).toBeLessThanOrEqual(MAX_DESCRIPTION);
  });

  it("uses the browser title as og:title", () => {
    expect(meta("property", "og:title")).toBe(TITLE);
  });

  it("repeats the description exactly as og:description, within 160 characters", () => {
    const ogDescription = meta("property", "og:description");
    expect(ogDescription).toBe(meta("name", "description"));
    expect(ogDescription.length).toBeLessThanOrEqual(MAX_DESCRIPTION);
  });

  it("declares og:type website", () => {
    expect(meta("property", "og:type")).toBe("website");
  });

  it("adds no web address or picture metadata", () => {
    for (const tag of tags(page, "meta")) {
      const key = tag.get("property") ?? tag.get("name") ?? tag.get("itemprop") ?? "";
      expect(key).not.toMatch(/(image|url)(:|$)/i);
      expect(tag.get("content") ?? "").not.toMatch(/https?:|www\.|\/\/|\.(png|jpe?g|gif|webp|svg|ico)\b/i);
    }
    const links = tags(page, "link").map((tag) => tag.get("rel") ?? "");
    // The one favicon is covered below, where it must be inline.
    expect(links.filter((rel) => /canonical|image_src|apple-touch-icon|mask-icon/i.test(rel))).toEqual([]);
  });
});

/** The href of the only icon link in the page, which must be in the head. */
function iconHref(html: string): string {
  const icons = (source: string) =>
    tags(source, "link").filter((tag) => /icon/i.test(tag.get("rel") ?? ""));
  expect(icons(html), "icon links in the page").toHaveLength(1);
  const inHead = icons(headOf(html));
  expect(inHead, "icon links in <head>").toHaveLength(1);
  expect(inHead[0]?.get("rel")?.toLowerCase().split(/\s+/)).toContain("icon");
  return inHead[0]?.get("href") ?? "";
}

/** The SVG markup the browser would get from the favicon's data URI. */
function iconSvg(href: string): string {
  expect(new URL(href, "https://goodcat.invalid/").protocol).toBe("data:");
  // A raw "#" starts a URL fragment and cuts the picture off there.
  expect(href).not.toContain("#");
  const parts = /^data:image\/svg\+xml((?:;[^;,]*)*),([\s\S]*)$/i.exec(href);
  expect(parts, "an image/svg+xml data URI").not.toBeNull();
  const [, parameters = "", payload = ""] = parts ?? [];
  return /;base64$/i.test(parameters) ? Buffer.from(payload, "base64").toString("utf8") : decodeURIComponent(payload);
}

/** Names of the elements in the SVG; fails on unbalanced or unquoted markup. */
function elements(svg: string): string[] {
  const names: string[] = [];
  const open: string[] = [];
  const rest = svg
    .replace(/<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->/g, "")
    .replace(/<(\/?)([a-z][\w:-]*)((?:\s+[\w:-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/gi, (_, end, name: string, _a, self) => {
      if (end) expect(open.pop(), `</${name}> closes its element`).toBe(name);
      else {
        names.push(name);
        if (!self) open.push(name);
      }
      return "";
    });
  expect(rest, "nothing but well-formed tags and text").not.toContain("<");
  expect(open, "unclosed elements").toEqual([]);
  return names;
}

/** Separately drawn marks: basic shapes, plus each subpath of each path. */
function marks(svg: string): number {
  const shapes = elements(svg).filter((name) => /^(circle|ellipse|rect|polygon|use)$/.test(name)).length;
  const subpaths = Array.from(svg.matchAll(/\sd\s*=\s*(?:"([^"]*)"|'([^']*)')/g), (m) =>
    (m[1] ?? m[2] ?? "").match(/m/gi)?.length ?? 0,
  );
  return subpaths.reduce((sum, count) => sum + count, shapes);
}

const NAMED: Record<string, string> = {
  white: "#ffffff", black: "#000000", gold: "#ffd700", yellow: "#ffff00", orange: "#ffa500",
  pink: "#ffc0cb", hotpink: "#ff69b4", purple: "#800080", indigo: "#4b0082", navy: "#000080",
};

/** WCAG relative luminance of every fill, stroke and stop colour in the SVG. */
function luminances(svg: string): number[] {
  const paints = svg.matchAll(/(?<![\w-])(?:fill|stroke|stop-color)\s*(?:=\s*["']|:)\s*(rgb\([^)]*\)|#?[\w-]+)/gi);
  return Array.from(paints, ([, paint = ""]) => paint.toLowerCase())
    .filter((paint) => !["none", "url", "transparent"].includes(paint))
    .map((paint) => {
      const colour = NAMED[paint] ?? paint;
      const hex = /^#([\da-f]{3}|[\da-f]{6})$/.exec(colour)?.[1];
      const channels = hex
        ? (hex.length === 3 ? [...hex].map((c) => c + c) : (hex.match(/../g) ?? [])).map((c) => parseInt(c, 16))
        : (/^rgb\(([^)]*)\)$/.exec(colour)?.[1]?.split(/[\s,]+/).map(Number) ?? []);
      expect(channels, `readable colour ${paint}`).toHaveLength(3);
      const [r = 0, g = 0, b = 0] = channels.map((v) =>
        v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
      );
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    });
}

function expectPawFavicon(html: string): void {
  const svg = iconSvg(iconHref(html)).trim();
  const names = elements(svg);
  expect(names[0]).toBe("svg");
  // Without the namespace a browser does not draw the image.
  expect(svg).toMatch(/<svg\b[^>]*\sxmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/);
  expect(names).not.toContain("image");
  expect(names).not.toContain("script");
  expect(svg.replace(/\sxmlns(:\w+)?\s*=\s*("[^"]*"|'[^']*')/g, "")).not.toMatch(/https?:|\/\/|@import/i);
  // A pad and at least three toes. Whether it looks like a paw is checked by eye.
  expect(marks(svg), "pad and toes").toBeGreaterThanOrEqual(4);
  // A light and a dark paint, so one of them stands out on either tab colour.
  const paints = luminances(svg);
  const contrast = (Math.max(...paints) + 0.05) / (Math.min(...paints) + 0.05);
  expect(contrast, "contrast between the favicon's paints").toBeGreaterThanOrEqual(3);
}

describe("paw favicon", () => {
  let outDir = "";
  let built = "";

  beforeAll(async () => {
    outDir = mkdtempSync(join(tmpdir(), "goodcat-favicon-"));
    await build({
      root: fileURLToPath(new URL("..", import.meta.url)),
      logLevel: "silent",
      build: { outDir, emptyOutDir: true },
    });
    built = strip(readFileSync(join(outDir, "index.html"), "utf8"));
  }, 60_000);

  afterAll(() => {
    if (outDir) rmSync(outDir, { recursive: true, force: true });
  });

  it("is declared inline in the real page", () => {
    expectPawFavicon(page);
  });

  it("is still declared, unchanged, in the built page", () => {
    expectPawFavicon(built);
    expect(iconHref(built)).toBe(iconHref(page));
  });
});
