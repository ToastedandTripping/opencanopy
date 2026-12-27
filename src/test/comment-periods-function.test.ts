// @vitest-environment node
import type { Context } from "@netlify/functions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler, { TRIAL, commentPeriodsFor, config } from "../../netlify/functions/comment-periods.mts";
import { MAX_PLANS } from "../lib/comment-periods/refresh";
import type { CommentPeriodRow, CommentPeriodsList } from "../lib/comment-periods/types";
import { FakePortal, SENTINELS, fakePlans } from "./fixtures/comment-periods";
import { fakeBlobs as blobs } from "./mocks/netlify-blobs";

const URL_ = "https://opencanopy.ca/api/comment-periods";
const NOW = new Date("2027-01-10T18:00:00Z");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const FRESH_CDN = "public, durable, max-age=10800, stale-while-revalidate=75600";
const STORED_CDN = "public, durable, max-age=60, stale-while-revalidate=3540";
const BROWSER = "public, max-age=0, must-revalidate";

const SWITCH = "comment-feed/switch";
const HOLD = "comment-feed/hold";
const LIST = "comment-feed/list";

let portal: FakePortal;
/** Every portal a test used, so that each one's calls are checked afterwards. */
let portals: FakePortal[];
let logged: string[];

function usePortal(count: number): FakePortal {
  portal = new FakePortal(fakePlans(count));
  portals.push(portal);
  return portal;
}

/** One fetch for the function: its store and the portal. */
const network = (input: string | URL | Request, init?: RequestInit) =>
  blobs.handles(input) ? blobs.fetch(input, init) : portal.fetch(input, init);

const ask = (url = URL_, deploy = "deploy-a", published: unknown = true) =>
  handler(new Request(url), { deploy: { id: deploy, published } } as unknown as Context);

/** Drops the stored list and the hold, so the next request starts afresh. */
function forget(): void {
  blobs.entries.delete(LIST);
  blobs.entries.delete(HOLD);
}

async function list(response?: Response): Promise<CommentPeriodsList> {
  const res = response ?? (await ask());
  expect(res.status).toBe(200);
  return (await res.json()) as CommentPeriodsList;
}

async function expectUnavailable(response: Response, reason = "unavailable") {
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ reason });
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("netlify-cdn-cache-control")).toBeNull();
  expect(response.headers.get("netlify-cache-tag")).toBe("comment-periods");
}

const rowFor = (body: CommentPeriodsList, index: number): CommentPeriodRow => {
  const row = body.rows.find((r) => r.id === 90000 + index);
  if (!row) throw new Error(`no row ${index}`);
  return row;
};

const failDetails = (indexes: number[]) => {
  portal.override = (call) =>
    call.kind === "detail" && indexes.includes(call.id! - 90000) ? "network-error" : undefined;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  blobs.reset();
  vi.stubEnv("NETLIFY_BLOBS_CONTEXT", blobs.context());
  vi.stubGlobal("fetch", network);
  portals = [];
  logged = [];
  vi.spyOn(console, "log").mockImplementation((...args) => void logged.push(args.join(" ")));
  vi.spyOn(console, "error").mockImplementation((...args) => void logged.push(args.join(" ")));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  // In every test, only the list of open plans and the plans' records are asked for.
  expect(portals.flatMap((used) => used.strays())).toEqual([]);
});

describe("how the function is reached", () => {
  it("is committed as no trial build", () => {
    expect(TRIAL).toBe(false);
  });

  it("has its own path, GET only, and a rate limit per visitor", () => {
    expect(config).toEqual({
      path: "/api/comment-periods",
      method: "GET",
      rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"] },
    });
  });

  it.each(["?x=1", "?cb=123", "?a=1&b=2"])("refuses %s with a 400 before the portal is called", async (query) => {
    usePortal(3);
    const res = await ask(URL_ + query);
    expect(res.status).toBe(400);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(portal.count()).toBe(0);
    expect(blobs.requests).toHaveLength(0);
  });
});

describe("the list", () => {
  it("builds one row per open plan from the record and the marker, and nothing more", async () => {
    usePortal(1);
    const body = await list();
    expect(body).toEqual({
      checkedAt: NOW.toISOString(),
      total: 1,
      missingDetails: 0,
      setAside: 0,
      rows: [
        {
          id: 90000,
          name: "Invented Plan 0",
          licensee: "EXAMPLE TIMBER LTD.",
          planType: "FSP",
          point: [-123.46, 50.99],
          district: "Example Natural Resource District",
          openDate: "2027-01-02",
          closedDate: "2027-02-01",
        },
      ],
    });
  });

  it("asks for open plans only, and names the site and nobody else", async () => {
    usePortal(1);
    await list();
    expect(portal.calls[0].url).toBe(
      "https://fom.nrs.gov.bc.ca/api/project/publicSummary?includeCommentOpen=true&includePostCommentOpen=false",
    );
    for (const call of portal.calls) expect(call.headers.get("user-agent")).toBe("opencanopy.ca");
  });

  it("passes no manager name, client number, description, email or address through", async () => {
    usePortal(3);
    const res = await ask();
    const text = await res.text();
    expect(res.status).toBe(200);
    for (const sentinel of Object.values(SENTINELS)) {
      expect(text).not.toContain(sentinel);
      expect(blobs.value(LIST)).not.toContain(sentinel);
    }
  });

  it("never lets a plan that is not open for comment through", async () => {
    usePortal(10);
    portal.plans[4].summary.workflowStateName = "Commenting Closed";
    const body = await list();
    expect(body.total).toBe(9);
    expect(body.rows.map((r) => r.id)).not.toContain(90004);
    expect(portal.calls.some((call) => call.id === 90004)).toBe(false);
  });

  it("keeps licensee text exactly as recorded", async () => {
    usePortal(1);
    portal.plans[0].summary.forestClientName = "  <b>Odd & Sons</b>  LTD.";
    expect((await list()).rows[0].licensee).toBe("  <b>Odd & Sons</b>  LTD.");
  });
});

describe("rows that cannot be read", () => {
  it("keeps all 101 rows when three records fail, and counts them", async () => {
    usePortal(101);
    failDetails([20, 50, 100]);
    const body = await list();
    expect(body.total).toBe(101);
    expect(body.rows).toHaveLength(101);
    expect(body.missingDetails).toBe(3);
    expect(rowFor(body, 50)).toMatchObject({ detail: "missing", district: null, openDate: null, closedDate: null });
    expect(rowFor(body, 51)).toMatchObject({ closedDate: "2027-02-01" });
    expect(rowFor(body, 51).detail).toBeUndefined();
  });

  it("still publishes when a fifth of the records fail, and not one more", async () => {
    const spread = Array.from({ length: 21 }, (_, i) => 10 + i * 4);
    usePortal(101);
    failDetails(spread.slice(0, 20));
    expect((await list()).missingDetails).toBe(20);

    forget();
    usePortal(101);
    failDetails(spread);
    await expectUnavailable(await ask());
  });

  it.each([
    ["a timestamp", "2027-02-01T00:00:00Z"],
    ["an impossible day", "2027-02-30"],
    ["words", "February 1"],
    ["nothing", null],
    ["the open date itself", "2027-01-02"],
    ["before the open date", "2026-12-01"],
  ])("treats a closed date that is %s as missing", async (_, closed) => {
    usePortal(10);
    portal.plans[3].detail.commentingClosedDate = closed;
    const body = await list();
    expect(rowFor(body, 3).closedDate).toBeNull();
    expect(body.missingDetails).toBe(1);
  });

  it("will not vouch for a closed date it cannot check against an open date", async () => {
    usePortal(10);
    delete portal.plans[3].detail.commentingOpenDate;
    const body = await list();
    expect(rowFor(body, 3)).toMatchObject({ openDate: null, closedDate: null });
  });

  it("answers 503 when the dates change format across the board", async () => {
    usePortal(10);
    for (const plan of portal.plans) plan.detail.commentingClosedDate = "01/02/2027";
    await expectUnavailable(await ask());
  });

  it("does not take another plan's record for this one", async () => {
    usePortal(10);
    portal.override = (call) =>
      call.kind === "detail" && call.id === 90003 ? Response.json(portal.plans[4].detail) : undefined;
    expect(rowFor(await list(), 3)).toMatchObject({ detail: "missing", closedDate: null });
  });

  it.each([
    ["no marker", undefined],
    ["a marker at zero", { type: "Point", coordinates: [0, 0] }],
    ["a marker that is not numbers", { type: "Point", coordinates: ["-123", "50"] }],
    ["a swapped marker", { type: "Point", coordinates: [50.9, -123.4] }],
  ])("keeps a plan with %s, without a location", async (_, geojson) => {
    usePortal(10);
    portal.plans[2].summary.geojson = geojson;
    const body = await list();
    expect(body.total).toBe(10);
    expect(rowFor(body, 2).point).toBeNull();
  });

  it("sets aside a row with no id or name and counts it", async () => {
    usePortal(10);
    delete portal.plans[0].summary.id;
    portal.plans[1].summary.name = "  ";
    const body = await list();
    expect(body.total).toBe(8);
    expect(body.setAside).toBe(2);
  });

  it("answers 503 when more than a fifth of rows are set aside or not open", async () => {
    usePortal(10);
    portal.plans[0].summary.name = null;
    portal.plans[1].summary.workflowStateName = "Commenting Closed";
    expect((await list()).total).toBe(8);

    forget();
    usePortal(10);
    portal.plans[0].summary.name = null;
    portal.plans[1].summary.workflowStateName = "Commenting Closed";
    portal.plans[2].summary.workflowStateName = "Commenting Closed";
    await expectUnavailable(await ask());
    expect(portal.count("detail")).toBe(0);
  });

  it("answers 503 when every row is renamed to another state", async () => {
    usePortal(10);
    for (const plan of portal.plans) plan.summary.workflowStateName = "Comments Open";
    await expectUnavailable(await ask());
  });

  it("answers 503 to an empty summary, never a list of none", async () => {
    usePortal(0);
    await expectUnavailable(await ask());
  });

  it("answers 503 to a summary that is not a list", async () => {
    usePortal(3);
    portal.override = (call) => (call.kind === "summary" ? Response.json({ message: "maintenance" }) : undefined);
    await expectUnavailable(await ask());
  });
});

describe("what it asks the Province for", () => {
  it("never asks for a spatial-feature address, in success, failure or retry", async () => {
    usePortal(10);
    let failures = 0;
    portal.override = (call) =>
      call.kind === "detail" && call.id === 90001 && failures++ === 0 ? new Response("", { status: 502 }) : undefined;
    await list();
    vi.setSystemTime(NOW.getTime() + 7 * HOUR);
    await list();
    vi.setSystemTime(NOW.getTime() + 14 * HOUR);
    failDetails([2]);
    await list();
    vi.setSystemTime(NOW.getTime() + 21 * HOUR);
    portal.down = true;
    await list();

    expect(portal.calls.length).toBeGreaterThan(30);
    expect(portal.calls.filter((call) => /spatial-feature/i.test(call.url))).toEqual([]);
    expect(portal.strays()).toEqual([]);
  });

  it("asks for the list once and each of 101 records once, eight at a time", async () => {
    usePortal(101);
    await list();
    expect(portal.count("summary")).toBe(1);
    expect(portal.count("detail")).toBe(101);
    expect(new Set(portal.calls.map((call) => call.url)).size).toBe(102);
    expect(portal.count()).toBe(102);
    expect(portal.maxInFlight).toBe(8);
    expect(blobs.asked(LIST, "GET")).toHaveLength(0);
    expect(blobs.asked(LIST, "PUT")).toHaveLength(1);
  });

  it("stores the list it serves, with the version of its shape, and only a good one", async () => {
    usePortal(3);
    const good = await list();
    expect(blobs.json(LIST)).toEqual({ format: 1, list: good });
    portal.down = true;
    vi.setSystemTime(NOW.getTime() + 3 * HOUR);
    await ask();
    expect(blobs.asked(LIST, "PUT")).toHaveLength(1);
    expect(blobs.json(LIST)).toEqual({ format: 1, list: good });
  });

  it("retries a failed call once", async () => {
    usePortal(3);
    let failures = 0;
    portal.override = (call) =>
      call.kind === "detail" && call.id === 90001 && failures++ === 0 ? new Response("", { status: 502 }) : undefined;
    expect(rowFor(await list(), 1).closedDate).toBe("2027-02-01");
    expect(portal.calls.filter((c) => c.kind === "detail" && c.id === 90001)).toHaveLength(2);
  });

  it("stops when the first eight records all fail", async () => {
    usePortal(101);
    portal.override = (call) => (call.kind === "detail" ? "network-error" : undefined);
    await expectUnavailable(await ask());
    expect(portal.count("detail")).toBe(16);
    expect(portal.count()).toBe(17);
  });

  it("asks once for a plan the list repeats, and lists it once", async () => {
    usePortal(101);
    const once = portal.plans.map((plan) => plan.summary);
    portal.override = (call) =>
      call.kind === "summary" ? Response.json([...once, ...once, ...once, ...once, ...once]) : undefined;
    const body = await list();
    expect(body.total).toBe(101);
    expect(new Set(body.rows.map((row) => row.id)).size).toBe(101);
    expect(portal.count()).toBe(102);
    expect(logged.join("\n")).toMatch(/repeated=404 /);
  });

  it("reads as many as 250 records, and above that reads none", async () => {
    expect(MAX_PLANS).toBe(250);
    usePortal(250);
    expect((await list()).total).toBe(250);
    expect(portal.count()).toBe(251);

    forget();
    usePortal(251);
    await expectUnavailable(await ask());
    expect(portal.count()).toBe(1);
    expect(logged.join("\n")).toMatch(/251 open plans, more than 250/);
  });

  it("keeps serving the stored list when the list of plans grows past the cap", async () => {
    usePortal(3);
    const good = await list();
    usePortal(251);
    vi.setSystemTime(NOW.getTime() + 3 * HOUR);
    expect(await list()).toEqual(good);
    expect(portal.count()).toBe(1);
  });

  const elsewhere = () => new Response(null, { status: 302, headers: { location: "https://example.invalid/moved" } });

  it("does not follow a redirect of the list of plans, or ask again", async () => {
    usePortal(3);
    portal.override = (call) => (call.kind === "summary" ? elsewhere() : undefined);
    await expectUnavailable(await ask());
    expect(portal.count()).toBe(1);
  });

  it("does not follow a redirect of a record, or ask again", async () => {
    usePortal(10);
    portal.override = (call) => (call.kind === "detail" && call.id === 90002 ? elsewhere() : undefined);
    expect(rowFor(await list(), 2)).toMatchObject({ detail: "missing", closedDate: null });
    expect(portal.count()).toBe(11);
  });

  const tooOften = () => new Response("", { status: 429, headers: { "retry-after": "600" } });

  it("asks nothing again when the list of plans says it is asked too often", async () => {
    usePortal(3);
    portal.override = (call) => (call.kind === "summary" ? tooOften() : undefined);
    await expectUnavailable(await ask());
    expect(portal.count()).toBe(1);
  });

  it("stops asking once a record says it is asked too often", async () => {
    usePortal(101);
    // The twentieth record: by then others are being read beside it.
    portal.override = (call) => (call.id === 90019 ? tooOften() : undefined);
    await expectUnavailable(await ask());
    expect(portal.calls.filter((call) => call.id === 90019)).toHaveLength(1);
    expect(portal.count("detail")).toBeLessThanOrEqual(20 + 7);
  });

  it("counts a reply over 5 MB as missing", async () => {
    usePortal(10);
    portal.override = (call) =>
      call.kind === "detail" && call.id === 90002
        ? Response.json({ ...portal.plans[2].detail, padding: "x".repeat(6 * 1024 * 1024) })
        : undefined;
    expect(rowFor(await list(), 2)).toMatchObject({ detail: "missing", closedDate: null });
  });

  it("stops calling at 45 seconds and publishes what has arrived", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    usePortal(101);
    // The last twenty records never answer: eight at a time, two tries of eight
    // seconds each, that is 48 seconds of waiting.
    portal.override = (call) => (call.kind === "detail" && call.id! >= 90081 ? "hang" : undefined);
    let answered: Response | undefined;
    const pending = ask().then((res) => (answered = res));
    await vi.advanceTimersByTimeAsync(45_001);
    expect(answered).toBeDefined();
    await pending;

    const body = await list(answered);
    expect(body.total).toBe(101);
    expect(body.missingDetails).toBe(20);
    expect(rowFor(body, 80).closedDate).toBe("2027-02-01");
    expect(Math.max(...portal.calls.map((call) => call.at - NOW.getTime()))).toBeLessThan(45_000);
  });

  it("gives each call eight seconds", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    usePortal(3);
    portal.override = (call) => (call.kind === "summary" ? "hang" : undefined);
    let answered: Response | undefined;
    const pending = ask().then((res) => (answered = res));
    await vi.advanceTimersByTimeAsync(15_999);
    expect(answered).toBeUndefined();
    await vi.advanceTimersByTimeAsync(2);
    expect(answered?.status).toBe(503);
    await pending;
  });

  it("logs the calls made, what is missing and the time taken, and nothing about visitors", async () => {
    usePortal(3);
    await handler(new Request(URL_, { headers: { "x-nf-client-connection-ip": "203.0.113.9", "user-agent": "Vis/1" } }), {
      deploy: { id: "deploy-a", published: true },
      ip: "203.0.113.9",
    } as unknown as Context);
    const lines = logged.join("\n");
    expect(lines).toMatch(/calls=4 /);
    expect(lines).toMatch(/rest=180m/);
    expect(lines).toMatch(/missingDetails=0 /);
    expect(lines).toMatch(/setAside=0/);
    expect(lines).toMatch(/ms=\d+/);
    expect(lines).not.toContain("203.0.113.9");
    expect(lines).not.toContain("Vis/1");
  });
});

describe("headers, and what a failure answers", () => {
  it("lets the CDN keep a good list three hours and serve it stale for the rest of a day", async () => {
    usePortal(3);
    const res = await ask();
    expect(res.status).toBe(200);
    expect(res.headers.get("netlify-cdn-cache-control")).toBe(FRESH_CDN);
    expect(res.headers.get("cache-control")).toBe(BROWSER);
    expect(res.headers.get("netlify-cache-tag")).toBe("comment-periods");
    expect(res.headers.get("content-type")).toMatch(/^application\/json/);
  });

  it("answers a failure with the last good list and its own checked time", async () => {
    usePortal(3);
    const good = await list();
    vi.setSystemTime(NOW.getTime() + 3 * HOUR);
    portal.down = true;
    blobs.requests = [];

    const res = await ask();
    expect(res.headers.get("netlify-cdn-cache-control")).toBe(STORED_CDN);
    expect(res.headers.get("cache-control")).toBe(BROWSER);
    expect(res.headers.get("netlify-cache-tag")).toBe("comment-periods");
    const body = await list(res);
    expect(body).toEqual(good);
    expect(body.checkedAt).toBe(NOW.toISOString());
    expect(blobs.asked(LIST, "GET")).toHaveLength(1);
    expect(blobs.asked(LIST, "PUT")).toHaveLength(0);
  });

  const HALF_HOUR = 30 * MINUTE;
  it.each([
    ["half an hour short of a day", 24 * HOUR - HALF_HOUR, "max-age=60, stale-while-revalidate=1740"],
    ["half a minute short of a day", 24 * HOUR - 30_000, "max-age=30, stale-while-revalidate=0"],
  ])("lets no cache hold a stored list past a day: %s", async (_, age, expected) => {
    usePortal(10);
    await list();
    blobs.put(HOLD, JSON.stringify({ until: NOW.getTime() + 25 * HOUR }));
    vi.setSystemTime(NOW.getTime() + age);
    const res = await ask();
    expect(res.status).toBe(200);
    expect(res.headers.get("netlify-cdn-cache-control")).toBe(`public, durable, ${expected}`);
  });

  it("counts the time a refresh took against the day", async () => {
    usePortal(3);
    portal.override = (call) => {
      if (call.kind === "summary") vi.setSystemTime(NOW.getTime() + 40_000);
      return undefined;
    };
    const res = await ask();
    expect(res.headers.get("netlify-cdn-cache-control")).toBe(
      "public, durable, max-age=10800, stale-while-revalidate=75560",
    );
  });

  it("leaves the portal alone for ten minutes when the list of plans fails", async () => {
    usePortal(3);
    await list();
    const failedAt = NOW.getTime() + 3 * HOUR;
    vi.setSystemTime(failedAt);
    portal.down = true;
    await ask();
    const calls = portal.count();

    portal.down = false;
    vi.setSystemTime(failedAt + 10 * MINUTE - 1_000);
    const held = await ask();
    expect(portal.count()).toBe(calls);
    expect(held.headers.get("netlify-cdn-cache-control")).toBe(STORED_CDN);
    expect((await list(held)).checkedAt).toBe(NOW.toISOString());

    vi.setSystemTime(failedAt + 10 * MINUTE);
    expect((await list()).checkedAt).toBe(new Date(failedAt + 10 * MINUTE).toISOString());
    expect(portal.count()).toBeGreaterThan(calls);
  });

  it("holds for three hours after a failure among the records, serving the last good list", async () => {
    usePortal(10);
    await list();
    const failedAt = NOW.getTime() + 3 * HOUR;
    vi.setSystemTime(failedAt);
    for (const plan of portal.plans) plan.detail.commentingClosedDate = "01/02/2027";
    await ask();
    const calls = portal.count();

    vi.setSystemTime(failedAt + 3 * HOUR - 1_000);
    const held = await ask();
    expect(portal.count()).toBe(calls);
    expect(held.headers.get("netlify-cdn-cache-control")).toBe(STORED_CDN);
    expect((await list(held)).checkedAt).toBe(NOW.toISOString());

    vi.setSystemTime(failedAt + 3 * HOUR);
    await ask();
    expect(portal.count()).toBe(calls + 11);
  });

  it("drops a list over a day old even while the portal is being left alone", async () => {
    usePortal(10);
    await list();
    for (const plan of portal.plans) plan.detail.commentingClosedDate = "01/02/2027";
    vi.setSystemTime(NOW.getTime() + 23 * HOUR);
    expect((await list()).checkedAt).toBe(NOW.toISOString());
    const calls = portal.count();

    vi.setSystemTime(NOW.getTime() + 24 * HOUR);
    await expectUnavailable(await ask());
    expect(portal.count()).toBe(calls);
  });

  it("answers 503, uncached, with no good list to fall back on, and holds off the portal", async () => {
    usePortal(3);
    portal.down = true;
    await expectUnavailable(await ask());
    const calls = portal.count();
    await expectUnavailable(await ask());
    expect(portal.count()).toBe(calls);
  });

  it("stops serving the last good list after a day", async () => {
    usePortal(3);
    await list();
    portal.down = true;
    vi.setSystemTime(NOW.getTime() + 25 * HOUR);
    await expectUnavailable(await ask());
  });
});

describe("one refresh at a time", () => {
  const together = (count: number) => Promise.all(Array.from({ length: count }, () => ask()));

  it("starts one refresh however many requests arrive together", async () => {
    usePortal(3);
    const replies = await together(20);
    expect(portal.count("summary")).toBe(1);
    expect(portal.count()).toBe(4);
    expect(replies.filter((res) => res.status === 200)).toHaveLength(1);
    for (const res of replies.filter((res) => res.status !== 200)) await expectUnavailable(res);
  });

  it("does the same once a hold has run out, and gives the rest the kept list", async () => {
    usePortal(3);
    await list();
    vi.setSystemTime(NOW.getTime() + 3 * HOUR);
    const replies = await together(20);
    expect(portal.count("summary")).toBe(2);
    expect(portal.count()).toBe(8);
    const lists = await Promise.all(replies.map((res) => list(res)));
    expect(lists.filter((body) => body.checkedAt === NOW.toISOString())).toHaveLength(19);
  });

  it("holds others off while a refresh runs, and for six hours after one that never ends", async () => {
    usePortal(3);
    // A reply that never comes, standing for a function stopped part way.
    portal.override = () => new Promise<undefined>(() => {});
    void ask();
    // Only the clock is faked, so this lets the request run as far as the portal.
    while (portal.count() === 0) await new Promise((resolve) => setImmediate(resolve));
    expect(portal.count()).toBe(1);
    portal.override = () => undefined;

    vi.setSystemTime(NOW.getTime() + 45_000);
    await expectUnavailable(await ask());
    expect(portal.count()).toBe(1);

    vi.setSystemTime(NOW.getTime() + 6 * HOUR - 1_000);
    await expectUnavailable(await ask());
    expect(portal.count()).toBe(1);

    vi.setSystemTime(NOW.getTime() + 6 * HOUR);
    expect((await list()).total).toBe(3);
  });

  it("makes no call when the hold cannot be taken", async () => {
    usePortal(3);
    blobs.holdsFail = true;
    await expectUnavailable(await ask());
    expect(portal.count()).toBe(0);
    expect(logged.join("\n")).toMatch(/hold unavailable/);

    blobs.holdsFail = false;
    await list();
    vi.setSystemTime(NOW.getTime() + 3 * HOUR);
    blobs.holdsFail = true;
    const calls = portal.count();
    expect((await list()).checkedAt).toBe(NOW.toISOString());
    expect(portal.count()).toBe(calls);
  });

  it("gives a new deploy the stored list, and no refresh of its own", async () => {
    usePortal(3);
    const good = await list();
    vi.setSystemTime(NOW.getTime() + HOUR);
    const res = await ask(URL_, "deploy-b");
    expect(await list(res)).toEqual(good);
    expect(res.headers.get("netlify-cdn-cache-control")).toBe(STORED_CDN);
    expect(portal.count()).toBe(4);
  });

  it("reads and writes the site's store with strong consistency, under the same names for every deploy", async () => {
    usePortal(3);
    await list();
    await list(await ask(URL_, "deploy-b"));
    expect(blobs.requests.every((request) => request.via === "strong")).toBe(true);
    expect([...new Set(blobs.requests.map((request) => request.key))].sort()).toEqual([HOLD, LIST, SWITCH]);
  });

  it("ignores a stored list of a shape it cannot read, but still honours the hold", async () => {
    usePortal(3);
    const good = await list();
    blobs.put(LIST, JSON.stringify({ format: 2, list: good }));
    await expectUnavailable(await ask());
    expect(portal.count()).toBe(4);
    expect(Object.keys(blobs.json(HOLD))).toEqual(["until"]);

    vi.setSystemTime(NOW.getTime() + 3 * HOUR);
    expect((await list()).total).toBe(3);
  });

  it("takes the hold even when the answer to taking it is lost", async () => {
    usePortal(3);
    let lost = false;
    blobs.fault = (request) => {
      if (lost || request.key !== HOLD || request.method !== "PUT") return undefined;
      lost = true;
      return "lost";
    };
    expect((await list()).total).toBe(3);
    // Sent, sent again and refused, and then the reset.
    expect(blobs.asked(HOLD, "PUT")).toHaveLength(3);
  });

  it("leaves alone a hold lifted while its refresh was running", async () => {
    usePortal(3);
    portal.override = (call) => {
      if (call.kind === "summary") blobs.entries.delete(HOLD);
      return undefined;
    };
    await list();
    expect(blobs.value(HOLD)).toBeUndefined();
  });

  it("does not put its own rest over a newer hold", async () => {
    usePortal(3);
    const newer = JSON.stringify({ until: NOW.getTime() + 6 * HOUR, by: "a later request" });
    portal.override = (call) => {
      if (call.kind === "summary") blobs.put(HOLD, newer);
      return undefined;
    };
    await list();
    expect(blobs.value(HOLD)).toBe(newer);
  });

  it("serves and keeps a finished refresh when the list cannot be stored", async () => {
    usePortal(3);
    blobs.fault = (request) => (request.key === LIST && request.method === "PUT" ? "error" : undefined);
    expect((await list()).total).toBe(3);
    expect(logged.join("\n")).toMatch(/list not stored/);
  });

  it("keeps a finished refresh for later when the switch cannot be read after it", async () => {
    usePortal(3);
    portal.override = (call) => {
      if (call.kind === "detail") blobs.fault = (request) => (request.key === SWITCH ? "error" : undefined);
      return undefined;
    };
    await expectUnavailable(await ask(), "switch-unreadable");
    blobs.fault = () => undefined;
    expect((await list()).total).toBe(3);
    expect(portal.count()).toBe(4);
  });

  it("asks nothing of the store after checking the switch for a fresh list", async () => {
    usePortal(3);
    await list();
    expect(blobs.requests.at(-1)).toMatchObject({ key: SWITCH, method: "GET" });
  });
});

describe("a hold and a stored list it will not trust", () => {
  const hold = (until: unknown) => blobs.put(HOLD, JSON.stringify({ until }));

  it("honours a hold as far ahead as a real one goes", async () => {
    usePortal(3);
    hold(NOW.getTime() + 6 * HOUR + 30_000);
    await expectUnavailable(await ask());
    expect(portal.count()).toBe(0);
  });

  it.each([
    ["just further than that", NOW.getTime() + 6 * HOUR + 2 * MINUTE],
    ["a year ahead", NOW.getTime() + 365 * 24 * HOUR],
  ])("takes a hold set %s for no hold, and says so", async (_, until) => {
    usePortal(3);
    hold(until);
    expect((await list()).total).toBe(3);
    expect(logged.join("\n")).toMatch(/further ahead than any real one/);
  });

  it("takes a hold that is nothing at all for no hold", async () => {
    usePortal(3);
    blobs.put(HOLD, "null");
    expect((await list()).total).toBe(3);
  });

  it.each([
    ["no rows", []],
    ["rows that are missing", undefined],
    ["rows that are no list", "none"],
  ])("serves no stored list with %s", async (_, rows) => {
    usePortal(3);
    const good = await list();
    blobs.put(LIST, JSON.stringify({ format: 1, list: { ...good, rows } }));
    await expectUnavailable(await ask());
    expect(portal.count()).toBe(4);
  });

  const refusals = () => logged.filter((line) => line.includes("claim on an expired hold refused"));

  it("says once that the store refused the tag it gave for an expired hold", async () => {
    usePortal(3);
    hold(NOW.getTime() - 1);
    blobs.fault = (request) => (request.key === HOLD && request.method === "PUT" ? "refused" : undefined);
    await expectUnavailable(await ask());
    expect(refusals()).toEqual(["comment-periods: claim on an expired hold refused, nobody else took it"]);
    expect(portal.count()).toBe(0);
  });

  it("says who got there first when another request takes an expired hold, and nothing about visitors", async () => {
    usePortal(3);
    hold(NOW.getTime() - 1);
    const visitor = { headers: { "x-nf-client-connection-ip": "203.0.113.9", "user-agent": "Vis/1" } };
    const context = { deploy: { id: "deploy-a", published: true }, ip: "203.0.113.9" } as unknown as Context;
    await Promise.all([handler(new Request(URL_, visitor), context), handler(new Request(URL_, visitor), context)]);
    expect(refusals()).toEqual(["comment-periods: claim on an expired hold refused, another request took it"]);
    expect(logged.join("\n")).not.toMatch(/203\.0\.113\.9|Vis\/1/);
  });

  it("says nothing of the kind when there was no hold to begin with", async () => {
    usePortal(3);
    await Promise.all([ask(), ask()]);
    expect(refusals()).toEqual([]);
  });
});

describe("a deploy that is not the published one", () => {
  const old = () => ask(URL_, "old", false);

  it.each([
    ["false", { published: false }],
    ["missing", {}],
    ["the word true", { published: "true" }],
    ["the number one", { published: 1 }],
  ])("takes no hold, calls nothing and writes nothing when published is %s", async (_, says) => {
    usePortal(3);
    const context = { deploy: { id: "old", ...says } } as unknown as Context;
    await expectUnavailable(await handler(new Request(URL_), context));
    expect(portal.count()).toBe(0);
    expect(blobs.requests.filter((request) => request.method !== "GET")).toEqual([]);
    expect(logged.join("\n")).toMatch(/deploy=old is not published, and no stored list/);
  });

  it("counts a context that says nothing of the deploy as not published", async () => {
    usePortal(3);
    await expectUnavailable(await handler(new Request(URL_), {} as Context));
    expect(portal.count()).toBe(0);
    expect(blobs.requests.filter((request) => request.method !== "GET")).toEqual([]);
  });

  it("serves the stored list, however long ago the hold ran out", async () => {
    usePortal(3);
    const good = await list();
    vi.setSystemTime(NOW.getTime() + 20 * HOUR);
    blobs.requests = [];
    const res = await old();
    expect(await list(res)).toEqual(good);
    expect(res.headers.get("netlify-cdn-cache-control")).toBe(STORED_CDN);
    expect(portal.count()).toBe(4);
    expect(blobs.asked(HOLD)).toHaveLength(0);
  });

  it("still obeys the switch", async () => {
    usePortal(3);
    await list();
    blobs.put(SWITCH, "off");
    await expectUnavailable(await old(), "off");
  });

  /**
   * An old deploy asked first every minute for two days, then the published one.
   * The portal answers the old one's code as it would read it: wrongly.
   */
  it.each<[string, () => void]>([
    ["reads a deadline wrongly", () => void (portal.plans[0].detail.commentingClosedDate = "2027-03-31")],
    ["can no longer read the portal", () => void portal.plans.forEach((p) => (p.detail.commentingClosedDate = "?"))],
  ])(
    "leaves production alone for 48 hours when its code %s",
    async (_, asOldCodeReads) => {
      usePortal(101);
      const right = structuredClone(portal.plans);
      await list();
      let oldCalls = 0;
      let wrong = 0;
      for (let minute = 1; minute < 48 * 60; minute++) {
        vi.setSystemTime(NOW.getTime() + minute * MINUTE);
        asOldCodeReads();
        const before = portal.count();
        await old();
        oldCalls += portal.count() - before;
        portal.plans = structuredClone(right);
        const res = await ask(URL_, "new");
        const body = res.status === 200 ? ((await res.json()) as CommentPeriodsList) : null;
        const fresh = body !== null && Date.now() - Date.parse(body.checkedAt) <= 3 * HOUR;
        if (!fresh || rowFor(body, 0).closedDate !== "2027-02-01") wrong += 1;
      }
      expect(oldCalls).toBe(0);
      expect(wrong).toBe(0);
      expect(portal.count()).toBe(2 * 816);
    },
    120_000,
  );
});

describe("a trial build, on a draft", () => {
  const trial = commentPeriodsFor(true);
  const draft = { deploy: { id: "draft1", published: false } } as unknown as Context;
  const tried = () => trial(new Request(URL_), draft);
  const OWN = "deploy:draft1:comment-feed";
  const siteRequests = () => blobs.requests.filter((request) => request.key.startsWith("comment-feed/"));

  it("refreshes in the draft's own store and never opens the site's", async () => {
    usePortal(3);
    blobs.put(SWITCH, "off");
    blobs.put(LIST, "the live list");
    blobs.put(HOLD, "the live hold");
    expect((await list(await tried())).total).toBe(3);
    expect(blobs.json(`${OWN}/list`).list.total).toBe(3);
    expect(blobs.json(`${OWN}/hold`).until).toBeGreaterThan(NOW.getTime());
    expect(siteRequests()).toEqual([]);
    expect(blobs.requests.every((request) => request.via === "strong")).toBe(true);
    expect([blobs.value(SWITCH), blobs.value(LIST), blobs.value(HOLD)]).toEqual(["off", "the live list", "the live hold"]);
  });

  it("obeys its own switch, and removes only its own list", async () => {
    usePortal(3);
    blobs.put(LIST, "the live list");
    portal.override = (call) => {
      if (call.kind === "detail") blobs.put(`${OWN}/switch`, "off");
      return undefined;
    };
    await expectUnavailable(await tried(), "off");
    expect(blobs.value(`${OWN}/list`)).toBeUndefined();
    expect(blobs.value(LIST)).toBe("the live list");
    expect(siteRequests()).toEqual([]);
  });

  it("opens no other store when it cannot tell which deploy it is", async () => {
    usePortal(3);
    await expectUnavailable(await trial(new Request(URL_), {} as Context), "switch-unreadable");
    expect(blobs.requests).toEqual([]);
    expect(portal.count()).toBe(0);
  });
});

describe("a day of calls to the Province", () => {
  const PLANS = 101;
  /** A healthy day: eight refreshes of one list and one record per plan. */
  const CEILING = 8 * (1 + PLANS);

  /**
   * One request a minute for 24 hours, every one reaching the function, as if no
   * cache in front of it kept anything. Stops early once the day is far past the
   * ceiling.
   */
  async function callsInADay(deploys = ["deploy-a"]): Promise<number> {
    for (let minute = 0; minute < 24 * 60 && portal.count() <= 2 * CEILING; minute++) {
      vi.setSystemTime(NOW.getTime() + minute * MINUTE);
      await Promise.all(deploys.map((deploy) => ask(URL_, deploy)));
    }
    return portal.count();
  }

  it("is one allowance for the site, however many deploys are asked at once", async () => {
    usePortal(PLANS);
    const calls = await callsInADay(["live", "old-1", "old-2", "draft-1", "draft-2"]);
    expect(calls).toBe(816);
  }, 120_000);

  const badGateway = () => new Response("", { status: 502 });

  /** Fails each address the first time and every other time after. */
  function failEveryFirstTry(): void {
    const tries = new Map<string, number>();
    portal.override = (call) => {
      const n = (tries.get(call.url) ?? 0) + 1;
      tries.set(call.url, n);
      return n % 2 === 1 ? badGateway() : undefined;
    };
  }

  it.each<[string, number, () => void]>([
    ["nothing is wrong", 816, () => {}],
    ["the portal is down", 288, () => void (portal.down = true)],
    [
      "the list of plans comes back empty",
      144,
      () => void (portal.override = (call) => (call.kind === "summary" ? Response.json([]) : undefined)),
    ],
    [
      "every record fails",
      136,
      () => void (portal.override = (call) => (call.kind === "detail" ? badGateway() : undefined)),
    ],
    [
      "the dates change format",
      816,
      () => {
        for (const plan of portal.plans) plan.detail.commentingClosedDate = "01/02/2027";
      },
    ],
    ["thirty of the records fail", 792, () => failDetails(Array.from({ length: 30 }, (_, i) => 10 + i))],
    [
      "the list of plans repeats every row five times",
      816,
      () => {
        const once = portal.plans.map((plan) => plan.summary);
        const five = [...once, ...once, ...once, ...once, ...once];
        portal.override = (call) => (call.kind === "summary" ? Response.json(five) : undefined);
      },
    ],
    [
      "every record is redirected",
      72,
      () =>
        void (portal.override = (call) =>
          call.kind === "detail"
            ? new Response(null, { status: 302, headers: { location: `${call.url}?moved` } })
            : undefined),
    ],
    [
      "every record says it is asked too often",
      72,
      () => void (portal.override = (call) => (call.kind === "detail" ? new Response("", { status: 429 }) : undefined)),
    ],
    [
      "no list can be stored",
      816,
      () => void (blobs.fault = (request) => (request.key === LIST && request.method === "PUT" ? "error" : undefined)),
    ],
    ["every call needs a second try", 816, failEveryFirstTry],
    [
      "no attempt ever reports back and every call needs a second try",
      816,
      () => {
        failEveryFirstTry();
        blobs.holdResetsFail = true;
      },
    ],
  ])(
    "stays within a healthy day when %s",
    async (_, expected, breakIt) => {
      usePortal(PLANS);
      breakIt();
      const calls = await callsInADay();
      expect(calls).toBeLessThanOrEqual(CEILING);
      expect(calls).toBe(expected);
    },
    120_000,
  );

  it("has a fixed ceiling: the most plans it will read, every call tried twice", async () => {
    usePortal(MAX_PLANS);
    failEveryFirstTry();
    for (let minute = 0; minute < 24 * 60; minute++) {
      vi.setSystemTime(NOW.getTime() + minute * MINUTE);
      await ask();
    }
    expect(portal.count()).toBe(8 * (1 + MAX_PLANS));
  }, 120_000);
});

describe("the switch", () => {
  const off = () => blobs.put("comment-feed/switch", "off");

  it("is on when nobody has set it, and reads with strong consistency", async () => {
    usePortal(3);
    await list();
    expect(blobs.asked(SWITCH).length).toBeGreaterThan(0);
    for (const request of blobs.asked(SWITCH)) expect(request.via).toBe("strong");
  });

  it("when off answers 503 off, calls nothing and serves no kept list", async () => {
    usePortal(3);
    await list();
    vi.setSystemTime(NOW.getTime() + 3 * HOUR);
    portal.down = true;
    await ask(); // leaves a hold beside the last good list
    off();
    const calls = portal.count();
    blobs.requests = [];

    await expectUnavailable(await ask(), "off");
    expect(portal.count()).toBe(calls);
    expect(blobs.asked(LIST)).toHaveLength(0);
  });

  it.each(["OFF", "paused", ""])("treats the value %j as off", async (value) => {
    usePortal(3);
    blobs.put("comment-feed/switch", value);
    await expectUnavailable(await ask(), "off");
    expect(portal.count()).toBe(0);
  });

  it("comes back on", async () => {
    usePortal(3);
    off();
    await expectUnavailable(await ask(), "off");
    blobs.put("comment-feed/switch", "on");
    expect((await list()).total).toBe(3);
  });

  it("takes the list down when the switch cannot be read, and does not call that off", async () => {
    usePortal(3);
    await list();
    blobs.readsFail = true;
    const calls = portal.count();
    blobs.requests = [];
    await expectUnavailable(await ask(), "switch-unreadable");
    expect(portal.count()).toBe(calls);
    expect(blobs.asked(LIST)).toHaveLength(0);
    expect(logged.join("\n")).toMatch(/switch unreadable/);
  });

  it("says the same of a switch that does not answer", async () => {
    vi.useFakeTimers();
    usePortal(3);
    blobs.readsHang = true;
    let answered: Response | undefined;
    const pending = ask().then((res) => (answered = res));
    await vi.advanceTimersByTimeAsync(8_001);
    expect(answered).toBeDefined();
    await pending;
    await expectUnavailable(answered!, "switch-unreadable");
    expect(portal.count()).toBe(0);
  });

  it("serves and keeps nothing when switched off while a refresh is running", async () => {
    usePortal(3);
    portal.override = (call) => {
      if (call.kind === "detail") off();
      return undefined;
    };
    await expectUnavailable(await ask(), "off");
    expect(blobs.value(LIST)).toBeUndefined();
  });

  it("removes a list it stored after the switch went off and the stored one was removed", async () => {
    usePortal(3);
    blobs.fault = (request) => {
      // As the script does, while the write is on its way.
      if (request.key === LIST && request.method === "PUT") off();
      return undefined;
    };
    await expectUnavailable(await ask(), "off");
    expect(blobs.value(LIST)).toBeUndefined();
  });

  it("serves nothing when the switch stops answering during a refresh", async () => {
    usePortal(3);
    portal.override = (call) => {
      if (call.kind === "detail") blobs.readsFail = true;
      return undefined;
    };
    await expectUnavailable(await ask(), "switch-unreadable");
  });

  it("does not fall back to the kept list when switched off during a failing refresh", async () => {
    usePortal(3);
    await list();
    vi.setSystemTime(NOW.getTime() + 3 * HOUR);
    portal.override = () => {
      off();
      return "network-error";
    };
    await expectUnavailable(await ask(), "off");
  });
});
