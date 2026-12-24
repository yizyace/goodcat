import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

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

// The real page, without comments or the contents of scripts and styles,
// so that commented-out or quoted markup never counts as metadata.
const page = readFileSync(new URL("../index.html", import.meta.url), "utf8")
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2\s*>)/gi, "$1$3");

const head = /<head\b[^>]*>([\s\S]*?)<\/head\s*>/i.exec(page)?.[1] ?? "";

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
    expect(links.filter((rel) => /canonical|icon|image_src/i.test(rel))).toEqual([]);
  });
});
