/**
 * The Province's open licence requires one sentence, word for word, wherever its data is
 * shown. This pins the sentence and every place that must carry it.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Footer } from "@/components/landing/Footer";
import PrivacyPage from "@/app/privacy/page";
import { DATA_LICENCE_HTML, DATA_LICENCE_URL } from "@/lib/site-links";

const SENTENCE =
  "Contains information licensed under the Open Government Licence \u2013 British Columbia.";
const root = resolve(__dirname, "../../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const text = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ");

describe("the open licence attribution", () => {
  it("is the licence's own wording, linked to the licence", () => {
    const el = document.createElement("div");
    el.innerHTML = DATA_LICENCE_HTML;
    expect(text(el)).toBe(SENTENCE);
    expect(el.querySelector("a")?.getAttribute("href")).toBe(DATA_LICENCE_URL);
  });

  it.each([
    ["the footer", <Footer key="f" />],
    ["/privacy", <PrivacyPage key="p" />],
  ])("is on %s with its link", (_name, page) => {
    const { container } = render(page);
    expect(text(container)).toContain(SENTENCE);
    expect(container.querySelector(`a[href="${DATA_LICENCE_URL}"]`)).not.toBeNull();
  });

  it("is in the README", () => {
    expect(read("README.md")).toContain(
      `Contains information licensed under the [Open Government Licence \u2013 British Columbia](${DATA_LICENCE_URL}).`
    );
  });

  it("is in the map's credit line and the printed report", () => {
    expect(read("src/components/map/CanopyMap.tsx")).toMatch(
      /compact: true, customAttribution: DATA_LICENCE_HTML[\s\S]*attributionControl=\{ATTRIBUTION\}/
    );
    expect(read("src/lib/export/pdf-generator.ts")).toContain("${DATA_LICENCE_HTML}");
  });
});
