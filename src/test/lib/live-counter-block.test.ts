/**
 * The live checks load production pages, and public/tracker.js has no test or
 * headless exclusion: every unblocked run is recorded as visits. The one helper
 * they all use keeps the page from sending anything to the counter.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { COUNTER, blockCounter } from "../../../scripts/live/block-counter.mjs";

const read = (path: string) => readFileSync(resolve(__dirname, "../../..", path), "utf-8");

/** A stand-in for a Playwright page or context that records what was installed. */
async function install(record?: (body: string) => void) {
  const scripts: Array<[(arg: unknown) => void, unknown]> = [];
  const routes: Array<[string, (route: { abort: () => void }) => unknown]> = [];
  const exposed: Record<string, unknown> = {};
  await blockCounter(
    {
      addInitScript: async (fn: (arg: unknown) => void, arg: unknown) => {
        scripts.push([fn, arg]);
      },
      route: async (url: string, handler: (route: { abort: () => void }) => unknown) => {
        routes.push([url, handler]);
      },
      exposeFunction: async (name: string, fn: unknown) => {
        exposed[name] = fn;
      },
    },
    record ? { record } : {},
  );
  /** Run the init scripts as the page would, with the exposed functions on window. */
  const load = () => {
    Object.assign(window, exposed);
    for (const [fn, arg] of scripts) fn(arg);
  };
  return { load, routes };
}

const original = { beacon: navigator.sendBeacon, fetch: window.fetch, blob: window.Blob };
let beacon: ReturnType<typeof vi.fn>;
let fetched: ReturnType<typeof vi.fn>;

beforeEach(() => {
  beacon = vi.fn(() => true);
  fetched = vi.fn(async () => new Response("ok"));
  Object.defineProperty(navigator, "sendBeacon", { value: beacon, configurable: true, writable: true });
  window.fetch = fetched as never;
});
afterEach(() => {
  Object.defineProperty(navigator, "sendBeacon", { value: original.beacon, configurable: true, writable: true });
  window.fetch = original.fetch;
  window.Blob = original.blob;
});

describe("blockCounter", () => {
  it("names the counter the site sends to", () => {
    expect(read("src/app/layout.tsx")).toContain(`data-endpoint="${COUNTER}"`);
  });

  it("swallows a beacon and a fetch to the counter in the page, and nothing else", async () => {
    const { load, routes } = await install();
    load();

    expect(navigator.sendBeacon(COUNTER, "x")).toBe(true);
    await window.fetch(COUNTER, { method: "POST", body: "x" });
    expect(beacon).not.toHaveBeenCalled();
    expect(fetched).not.toHaveBeenCalled();

    navigator.sendBeacon("https://example.com/other", "x");
    await window.fetch("https://example.com/other");
    expect(beacon).toHaveBeenCalledTimes(1);
    expect(fetched).toHaveBeenCalledTimes(1);
    // No routing: it would turn off the HTTP cache for every check.
    expect(routes).toHaveLength(0);
  });

  it("keeps the shipped tracker from sending anything", async () => {
    (await install()).load();
    window.sessionStorage.clear();
    const script = document.createElement("script");
    script.setAttribute("data-site-id", "opencanopy");
    script.setAttribute("data-endpoint", COUNTER);
    document.head.appendChild(script);

    new Function(read("public/tracker.js"))();

    expect(beacon).not.toHaveBeenCalled();
    expect(fetched).not.toHaveBeenCalled();
    script.remove();
  });

  it("hands a recording check each payload as it is made, and sends nothing", async () => {
    const record = vi.fn();
    const { load, routes } = await install(record);
    load();

    navigator.sendBeacon(COUNTER, new Blob(['{"type":"pageview"}']));
    await window.fetch(COUNTER, { method: "POST", body: '{"type":"event"}' });

    expect(record.mock.calls).toEqual([['{"type":"pageview"}'], ['{"type":"event"}']]);
    expect(beacon).not.toHaveBeenCalled();
    expect(fetched).not.toHaveBeenCalled();
    expect(routes.map(([url]) => url)).toEqual([COUNTER]);
    const abort = vi.fn();
    routes[0][1]({ abort });
    expect(abort).toHaveBeenCalled();
  });
});
