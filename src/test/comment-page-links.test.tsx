/** The ways in to /comment from the landing page and the map. */

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LayerPanel } from "@/components/panels/LayerPanel";
import { CtaSection } from "@/components/story/CtaSection";

afterEach(cleanup);

const commentLinks = (container: HTMLElement) => [...container.querySelectorAll<HTMLAnchorElement>('a[href="/comment"]')];
const clean = (element: Element) => (element.textContent ?? "").replace(/\s+/g, " ").trim();

describe("links to the comment page", () => {
  it("the landing page's closing section, with the second sentence as the link", () => {
    const { container } = render(<CtaSection />);
    const [link] = commentLinks(container);
    expect(clean(link)).toBe("See which plans are open and how long each has left.");
    expect(clean(link.closest("p")!)).toBe(
      "The next cutblocks are still on paper, and the public can comment on them. See which plans are open and how long each has left.",
    );
  });

  it("the foot of the layer panel, on both screen sizes", () => {
    const { container } = render(<LayerPanel enabledLayers={[]} onToggleLayer={vi.fn()} onClose={vi.fn()} />);
    expect(commentLinks(container).map(clean)).toEqual([
      "Logging plans open for comment",
      "Logging plans open for comment",
    ]);
  });
});
