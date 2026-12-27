/**
 * The crash-report link (MapErrorBoundary) is a mailto whose body carries the
 * full page URL, map view included. Until 2026-10-07 the tracker forwarded the
 * whole href as `email_click.email`, so clicking "report this issue" sent that
 * URL to analytics before the reader decided whether to send the email.
 *
 * This runs the shipped public/tracker.js, clicks a real mailto with a body,
 * and decodes what the beacon carried.
 *
 * The address
 * of /map follows the camera, so the tracker sends the page address as origin
 * plus path, with no query and no fragment.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const trackerSrc = readFileSync(resolve(__dirname, "../../../public/tracker.js"), "utf-8");

const SENTINEL_URL = "https://opencanopy.ca/map#lat=49.12345&lng=-123.98765&z=11";

function crashReportHref(): string {
  const subject = encodeURIComponent("OpenCanopy map error");
  const body = encodeURIComponent(`Error: boom\nURL: ${SENTINEL_URL}`);
  return `mailto:opencanopymap@gmail.com?subject=${subject}&body=${body}`;
}

describe("tracker email_click", () => {
  let sent: string[];
  let originalBeacon: typeof navigator.sendBeacon | undefined;

  beforeEach(async () => {
    sent = [];
    originalBeacon = navigator.sendBeacon;
    const beacon = vi.fn((_url: string, data: Blob) => {
      sent.push(data as unknown as string);
      return true;
    });
    Object.defineProperty(navigator, "sendBeacon", { value: beacon, configurable: true });
    new Function(trackerSrc)();
  });

  afterEach(() => {
    Object.defineProperty(navigator, "sendBeacon", { value: originalBeacon, configurable: true });
    document.body.innerHTML = "";
  });

  it("sends the recipient address only, never the subject or body of a crash report", async () => {
    const a = document.createElement("a");
    a.href = crashReportHref();
    a.textContent = "Report this issue";
    document.body.appendChild(a);
    a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));

    const payloads = await Promise.all(sent.map((b) => (b as unknown as Blob).text()));
    const clicks = payloads.map((p) => JSON.parse(p)).filter((p) => p.eventType === "email_click");
    expect(clicks, "no email_click event was sent").toHaveLength(1);
    expect(clicks[0].eventData).toEqual({ email: "opencanopymap@gmail.com" });

    // Decoded, not literal: an encoded body would slip past a plain substring check.
    for (const p of payloads) {
      const decoded = decodeURIComponent(p);
      expect(decoded).not.toContain("lat=49.12345");
      expect(decoded).not.toContain("body=");
      expect(decoded).not.toContain("subject=");
    }
  });
});

const setURL = (url: string) =>
  (window as unknown as { happyDOM: { setURL: (url: string) => void } }).happyDOM.setURL(url);

describe("tracker page address", () => {
  let sent: Blob[];
  let originalBeacon: typeof navigator.sendBeacon | undefined;

  beforeEach(() => {
    sent = [];
    originalBeacon = navigator.sendBeacon;
    Object.defineProperty(navigator, "sendBeacon", {
      value: vi.fn((_url: string, data: Blob) => {
        sent.push(data);
        return true;
      }),
      configurable: true,
    });
    // setURL, not replaceState: the earlier mailto click navigated happy-dom away.
    setURL("https://opencanopy.ca/map?ref=SENTQUERY#lat=49.31415&lng=-123.1&z=10");
    new Function(trackerSrc)();
  });

  afterEach(() => {
    Object.defineProperty(navigator, "sendBeacon", { value: originalBeacon, configurable: true });
    document.body.innerHTML = "";
    setURL("http://localhost:3000/");
  });

  it("sends neither the query nor the fragment, in the page view or any event", async () => {
    const a = document.createElement("a");
    a.href = "mailto:opencanopymap@gmail.com";
    // Keep happy-dom on the page: it would follow the link.
    a.addEventListener("click", (e) => e.preventDefault());
    document.body.appendChild(a);
    a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    hidden.mockRestore();
    window.dispatchEvent(new Event("beforeunload"));
    window.analyticsTracker.trackEvent("custom", {});

    const payloads = await Promise.all(sent.map((b) => b.text()));
    const parsed = payloads.map((p) => JSON.parse(p));
    const pageViews = parsed.filter((p) => p.type === "pageview");
    expect(pageViews).toHaveLength(1);
    expect(pageViews[0].pageUrl).toBe("https://opencanopy.ca/map");
    expect(new Set(parsed.map((p) => p.eventType).filter(Boolean))).toEqual(
      new Set(["email_click", "tab_hidden", "tab_visible", "time_on_page", "custom"]),
    );
    for (const p of payloads) {
      const decoded = decodeURIComponent(p);
      expect(decoded).not.toContain("49.31415");
      expect(decoded).not.toContain("SENTQUERY");
    }
  });

  it.each([
    ["an outside link", "<a href='https://records.example/public/projects?id=4821#details'>Official record</a>", "outbound_click", { url: "records.example", text: "Official record" }],
    ["a menu link", "<nav><a href='/map?from=x#lat=49.12345&lng=-123.98765'>Map</a></nav>", "nav_click", { href: "/map", text: "Map" }],
    ["a button link", "<a class='btn' href='/map#lat=49.12345&lng=-123.98765'>Open</a>", "cta_click", { href: "/map", text: "Open", class: "btn" }],
  ])("sends no query or map position for %s", async (_name, html, type, expected) => {
    document.body.innerHTML = html;
    document.querySelector("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    const payloads = await Promise.all(sent.map((b) => (b as unknown as Blob).text()));
    const [click] = payloads.map((p) => JSON.parse(p)).filter((p) => p.eventType === type);
    const want = "href" in expected ? { ...expected, href: window.location.origin + expected.href } : expected;
    expect(click?.eventData).toEqual(want);
    for (const p of payloads) expect(decodeURIComponent(p)).not.toMatch(/4821|49\.12345|123\.98765|from=x/);
  });
});

declare global {
  interface Window {
    analyticsTracker: { trackEvent: (type: string, data: Record<string, unknown>) => void };
  }
}
