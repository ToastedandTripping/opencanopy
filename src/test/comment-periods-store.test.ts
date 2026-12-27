// @vitest-environment node
/**
 * The store failing for a moment, or for good, with the client waiting between
 * tries as long as it does in a deployed function: 5 s.
 */
import type { Context } from "@netlify/functions";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "../../netlify/functions/comment-periods.mts";
import { FakePortal, fakePlans } from "./fixtures/comment-periods";
import { fakeBlobs as blobs, type BlobsRequest, type Fault } from "./mocks/netlify-blobs";

// The client reads this once, as it loads, so it is set before the imports run.
const NODE_ENV = vi.hoisted(() => {
  const before = process.env.NODE_ENV;
  (process.env as Record<string, string>).NODE_ENV = "production";
  return before;
});

const SWITCH = "comment-feed/switch";
const HOLD = "comment-feed/hold";
const LIST = "comment-feed/list";
const NOW = new Date("2027-01-10T18:00:00Z");

let portal: FakePortal;

const network = (input: string | URL | Request, init?: RequestInit) =>
  blobs.handles(input) ? blobs.fetch(input, init) : portal.fetch(input, init);

/** Asks once, and lets the clock run until the answer is in: how long that took. */
async function ask(): Promise<{ status: number; reason?: string; total?: number; ms: number }> {
  const started = Date.now();
  let done: Response | undefined;
  const pending = handler(new Request("https://opencanopy.ca/api/comment-periods"), {
    deploy: { id: "deploy-a", published: true },
  } as unknown as Context).then((res) => (done = res));
  while (!done && Date.now() - started < 120_000) await vi.advanceTimersByTimeAsync(100);
  const res = await pending;
  return { status: res.status, ...(await res.json()), ms: Date.now() - started };
}

/** Fails the first request that matches, and no other. */
function once(matches: (request: BlobsRequest) => boolean, fault: Fault = "error"): void {
  let spent = false;
  blobs.fault = (request) => {
    if (spent || !matches(request)) return undefined;
    spent = true;
    return fault;
  };
}

const is = (key: string, method: string) => (request: BlobsRequest) =>
  request.key === key && request.method === method;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  blobs.reset();
  portal = new FakePortal(fakePlans(3));
  vi.stubEnv("NETLIFY_BLOBS_CONTEXT", blobs.context());
  vi.stubGlobal("fetch", network);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  expect(portal.strays()).toEqual([]);
});

afterAll(() => {
  (process.env as Record<string, string | undefined>).NODE_ENV = NODE_ENV;
});

describe("a store that fails for a moment", () => {
  it.each<[string, (request: BlobsRequest) => boolean]>([
    ["reading the switch", is(SWITCH, "GET")],
    ["reading the hold", is(HOLD, "GET")],
    ["taking the hold", is(HOLD, "PUT")],
    ["storing the list", is(LIST, "PUT")],
    ["reading the switch after the refresh", (request) => request.key === SWITCH && portal.count() > 0],
  ])("is tried again 5 s later, and the refresh goes through: %s", async (_, matches) => {
    once(matches);
    const answer = await ask();
    expect(answer).toMatchObject({ status: 200, total: 3 });
    expect(answer.ms).toBeGreaterThanOrEqual(5_000);
    expect(answer.ms).toBeLessThan(6_000);
    expect(portal.count()).toBe(4);
    expect(blobs.json(LIST).list.total).toBe(3);
    expect(blobs.json(HOLD)).toEqual({ until: expect.any(Number) });
  });

  it("does not leave a hold with nothing behind it when the answer to taking it is lost", async () => {
    once(is(HOLD, "PUT"), "lost");
    expect(await ask()).toMatchObject({ status: 200, total: 3 });
    expect(blobs.json(HOLD).until).toBeLessThan(NOW.getTime() + 4 * 60 * 60_000);
  });
});

describe("a store that goes on failing", () => {
  it("is not written to after the function has given up on it", async () => {
    blobs.fault = (request) => (is(HOLD, "PUT")(request) ? "error" : undefined);
    expect(await ask()).toMatchObject({ status: 503, reason: "unavailable" });
    expect(portal.count()).toBe(0);
    const tries = blobs.asked(HOLD, "PUT").length;
    expect(tries).toBe(2);

    blobs.fault = () => undefined;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(blobs.asked(HOLD, "PUT")).toHaveLength(tries);
    expect(blobs.value(HOLD)).toBeUndefined();
  });

  it("is given up on after 8 s", async () => {
    blobs.fault = () => "hang";
    const answer = await ask();
    expect(answer).toMatchObject({ status: 503, reason: "switch-unreadable" });
    expect(answer.ms).toBeGreaterThanOrEqual(8_000);
    expect(answer.ms).toBeLessThan(8_500);
  });

  it("still answers inside the function's 60 s when everything is slow", async () => {
    portal = new FakePortal(fakePlans(101));
    // Every store call fails once before it works, and the last records never answer.
    const failed = new Set<string>();
    blobs.fault = (request) => {
      const call = `${request.method} ${request.key} ${portal.count() > 0}`;
      if (failed.has(call)) return undefined;
      failed.add(call);
      return "error";
    };
    portal.override = (call) => (call.id !== null && call.id >= 90081 ? "hang" : undefined);
    const answer = await ask();
    expect(answer).toMatchObject({ status: 200, total: 101 });
    expect(answer.ms).toBeLessThan(58_000);
    expect(blobs.json(LIST).list.total).toBe(101);
    expect(blobs.json(HOLD)).toEqual({ until: expect.any(Number) });
  });
});
