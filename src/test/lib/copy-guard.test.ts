/**
 * Phrases the public site must not say, because the data does not support them
 * (and the long dash, which the site does not use).
 *
 * Source files are read through the TypeScript parser, so only string literals and
 * JSX text are checked and comments are free. The layer registry is read through
 * its exported public layers, because withdrawn layers are never shown.
 */

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join, relative, resolve } from "path";
import ts from "typescript";
import { LAYER_REGISTRY_AVAILABLE } from "@/lib/layers/registry";
import { CHAPTERS } from "@/data/chapters";
import { HOT_SPOTS } from "@/data/hotspots";

const root = resolve(__dirname, "../../..");

const BANNED: [string, RegExp][] = [
  ["by 1950", /by 1950/i],
  ["full picture is worse", /full picture is worse/i],
  ["0.3%", /(?<![\d.])0\.3%/],
  ["species at risk", /species at risk/i],
  ["real-time", /real-time/i],
  ["every tree", /every tree/i],
  ["Nothing is modelled", /nothing is modelled/i],
  ["long dash", /\u2014|&mdash;/],
];

/** Whole files that are left as they are, and why. */
const EXCEPT_FILES: Record<string, string> = {
  "src/components/panels/CalculatorPanel.tsx": "calculator wording waits for its redesign",
  "src/lib/export/pdf-generator.ts": "the calculator's printed report, same reason",
  "src/lib/layers/registry.ts": "checked below through the public layers only",
  "src/app/opengraph-image.alt.txt": "describes the card picture, which is redrawn with it",
  "src/app/twitter-image.alt.txt": "describes the card picture, which is redrawn with it",
};

/** Single strings that are left: the calculator's messages on the map page. */
const EXCEPT_STRINGS: Record<string, RegExp[]> = {
  "src/app/map/page.tsx": [
    /^Forest data format changed/,
    /^This is taking longer than expected/,
    /^Too many requests/,
    /^Forest data unavailable/,
  ],
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "test" ? [] : sourceFiles(path);
    return /(?<!\.test)\.(tsx?|alt\.txt)$|\.alt\.txt$/.test(entry.name) ? [path] : [];
  });
}

function visibleStrings(path: string): string[] {
  const source = readFileSync(path, "utf8");
  if (path.endsWith(".txt")) return [source];
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteralLike(node) ||
      ts.isJsxText(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      out.push(node.text.replace(/\s+/g, " ").trim());
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true));
  return out;
}

function offences(where: string, text: string): string[] {
  return BANNED.filter(([, pattern]) => pattern.test(text)).map(
    ([name]) => `${where}: [${name}] ${text.slice(0, 90)}`
  );
}

describe("public copy", () => {
  it("says none of the banned phrases", () => {
    const found = ["app", "components", "data", "hooks", "lib"]
      .flatMap((dir) => sourceFiles(join(root, "src", dir)))
      .flatMap((path) => {
        const name = relative(root, path);
        if (name in EXCEPT_FILES) return [];
        return visibleStrings(path)
          .filter((text) => !EXCEPT_STRINGS[name]?.some((p) => p.test(text)))
          .flatMap((text) => offences(name, text));
      });
    expect(found).toEqual([]);
  });

  it("says none of them in a public layer's words", () => {
    const found = LAYER_REGISTRY_AVAILABLE.flatMap((layer) =>
      [
        layer.label,
        layer.description,
        layer.legendNote,
        ...layer.legendItems.flatMap((item) => [item.label, item.note]),
      ].flatMap((text) => (text ? offences(layer.id, text) : []))
    );
    expect(found).toEqual([]);
  });
});

describe("source links", () => {
  it("each sits on words that are in its line", () => {
    const linked = CHAPTERS.flatMap((c) => [
      [c.body, c.bodyLink] as const,
      [c.citation, c.citationLink] as const,
    ])
      .concat(HOT_SPOTS.map((h) => [h.description, h.link] as const))
      .filter(([, link]) => link);
    expect(linked.length).toBeGreaterThan(0);
    for (const [line, link] of linked) expect(line).toContain(link!.words);
  });
});
