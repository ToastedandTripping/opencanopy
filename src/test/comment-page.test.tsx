/**
 * /comment in a browser: what a visitor sees as the list loads, sorts, ages,
 * loses rows and goes down. Every sentence is written out here in full, so a
 * changed word fails. All plans, holders and places are invented.
 */

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_MAPTILER_KEY = "test-key";
});

import Page, { metadata } from "@/app/comment/page";
import type { CommentPeriodRow, Position } from "@/lib/comment-periods/types";

/** 2:10 pm on December 26, 2026 in BC. */
const NOW = Date.parse("2026-12-26T21:10:00Z");
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const TOWN: Position = [-122, 51];
/** A position this many kilometres due north of the town. */
const north = (km: number): Position => [TOWN[0], TOWN[1] + km / 111.195];

let nextId = 9000;
function plan(over: Partial<CommentPeriodRow> = {}): CommentPeriodRow {
  nextId += 1;
  return {
    id: nextId,
    name: `Plan ${nextId}`,
    licensee: "EXAMPLE TIMBER LTD.",
    planType: "FSP",
    point: north(100),
    district: "Sample River",
    openDate: "2026-12-05",
    closedDate: "2027-01-04",
    ...over,
  };
}

// ── The server and the geocoder ─────────────────────────────

type Reply = { status: number; body: unknown } | { fails: true } | { hangs: true };

let server: Reply;
let fetches: string[] = [];
let geocoded: { id: string; text: string; place_type: string[]; center: number[] }[] | "fails" = [];

const json = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body }) as Response;

const listReply = (rows: CommentPeriodRow[], over: Record<string, unknown> = {}): Reply => ({
  status: 200,
  body: {
    checkedAt: new Date(Date.now()).toISOString(),
    total: rows.length,
    rows,
    missingDetails: 0,
    setAside: 0,
    ...over,
  },
});

const exampleville = { id: "t1", text: "Exampleville", place_type: ["place"], center: TOWN };

function fakeFetch(url: string, init?: RequestInit): Promise<Response> {
  fetches.push(String(url));
  if (String(url).startsWith("https://api.maptiler.com/geocoding/")) {
    return Promise.resolve(geocoded === "fails" ? json(500, {}) : json(200, { features: geocoded }));
  }
  const reply = server;
  if ("fails" in reply) return Promise.reject(new TypeError("Failed to fetch"));
  if ("hangs" in reply) {
    return new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
  }
  return Promise.resolve(json(reply.status, reply.body));
}

const listCalls = () => fetches.filter((url) => url === "/api/comment-periods").length;

// ── The browser ─────────────────────────────────────────────

let visibility: DocumentVisibilityState;
let media: Set<string>;
let scrolls: { element: Element; options: unknown }[];

const DESKTOP = ["(min-width: 1024px)"];
const PHONE = ["(max-width: 767px)"];
const STILL = "(prefers-reduced-motion: reduce)";

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  nextId = 9000;
  fetches = [];
  geocoded = [exampleville];
  server = listReply([plan()]);
  visibility = "visible";
  media = new Set(PHONE);
  scrolls = [];
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: media.has(query),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  Element.prototype.scrollIntoView = function (this: Element, options?: unknown) {
    scrolls.push({ element: this, options });
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// ── Helpers ─────────────────────────────────────────────────

const wait = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

async function open() {
  const view = render(<Page />);
  await wait();
  return view;
}

const clean = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const all = (selector: string) => [...document.querySelectorAll(selector)].map(clean);
const mainText = () => clean(document.querySelector("main"));
const headings = () => all("main section[aria-labelledby] > h2");
const names = () => all("main h3");
const status = () => document.querySelector<HTMLElement>('main [role="status"]')!;
const input = () => document.querySelector<HTMLInputElement>('input[type="text"]');
const sortLine = () => document.querySelectorAll('main p[role="status"]')[0];
const paragraph = (text: string) => [...document.querySelectorAll("p")].find((p) => clean(p) === text);
const link = (text: string) => [...document.querySelectorAll("a")].find((a) => clean(a) === text);
/** Document order: true when `a` comes before `b`. */
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

async function type(value: string) {
  fireEvent.change(input()!, { target: { value } });
  await wait(300);
}

async function chooseTown() {
  await type("Exampleville");
  fireEvent.click(document.querySelector('[role="option"]')!);
  await wait();
}

/** A server row: name, days from December 26 to its last day, km north of the town. */
const at = (name: string, closedDate: string | null, km: number | null) =>
  plan({ name, closedDate, point: km === null ? null : north(km) });

// ── The words ───────────────────────────────────────────────

const LOADING = "Getting the Province's list. This can take a few seconds.";
const SLOW = "Still waiting for the Province's list. It can take up to a minute.";
const UNREACHABLE =
  "We couldn't reach the Province's list just now, so we are not showing one. The plans are still on the Province's own site.";
const OFF = "We are not showing the list at the moment. Every open plan is on the Province's own site.";
const EXPLANATION =
  "Plans for new cutblocks and logging roads are posted for public comment, and most people never hear about one until its window has closed. This page is here so you hear in time.";
const LISTS = "This page lists the plans open now and sends you to the official record to comment.";
const BY_DEADLINE = "Sorted by the nearest deadline. Enter a town to see the plans closest to it.";
const BY_DISTANCE =
  "Sorted by distance from Exampleville, in a straight line to the marker the Province gives each plan. The work itself can be spread over a wide area around it.";
const GEOCODER =
  "The town you type is sent to MapTiler, the company behind the map's search, to find it. It is not kept by this site.";
const DATES =
  "These are the Province's dates, in Pacific time, and they can change. Check the official record before you rely on one, and don't leave your comment to the last evening.";
const NOT_HERE =
  "Plans whose comment period has ended are not listed, and they may still be logged. An empty area on this list does not mean nothing is planned there.";
const WHO = "OpenCanopy is not the Province and does not receive your comment. Names appear here as the Province records them.";
const USEFUL = [
  "A comment does the most when it is specific. Say which block or road you mean, using the name or number on the plan, so nobody has to guess.",
  "Say how you use the place. You might draw water below it, walk a trail through it, hunt there or live beside it, and that is something the plan's author may not know.",
  "Ask for a change that could be made, such as a wider strip left along a creek or a block moved off a trail. Then ask a question, because a question invites a reply.",
  "Write it in your own words. There is no letter to copy here.",
];
const LAST_DAY = "Today is the last day to comment, until 11:59 pm";
const NO_LOCATION = "Location not available here";
const NO_DEADLINE = "The deadline for this plan is not available here, and the official record has it.";
const TIMBER =
  "Where a plan is proposed by a Timber Sales Manager, that is BC Timber Sales, the Province's own timber sales agency.";
const PORTAL = "Open the Forest Operations Map site";

/** Nothing of a list: no count, no plans, no search, no sentence that speaks of one. */
function expectNoList(message: string) {
  expect(clean(status())).toBe(message);
  expect(names()).toEqual([]);
  expect(headings()).toEqual([]);
  expect(input()).toBeNull();
  expect(mainText()).not.toMatch(/open for comment\. We last|open for comment\.We|\b0 logging/);
  expect(mainText()).not.toContain(LISTS);
  expect(mainText()).not.toContain(DATES);
  expect(mainText()).not.toContain(NOT_HERE);
  // What stays up.
  expect(paragraph(EXPLANATION)).toBeTruthy();
  expect(paragraph(WHO)).toBeTruthy();
  expect(all("section h2")).toContain("What makes a comment useful");
  expect(link(PORTAL)?.getAttribute("href")).toBe("https://fom.nrs.gov.bc.ca/public/projects");
}

// ── Loading and the first view ──────────────────────────────

describe("while the list loads", () => {
  it("says so, keeps the search usable, and says it again differently after ten seconds", async () => {
    server = { hangs: true };
    await open();
    expect(all("h1")).toEqual(["Logging plans open for comment"]);
    expect(clean(status())).toBe(LOADING);
    expect(input()).not.toBeNull();
    expect(clean(sortLine())).toBe("");
    expect(paragraph(`${EXPLANATION} ${LISTS}`)).toBeTruthy();
    expect(names()).toEqual([]);
    await wait(9_999);
    expect(clean(status())).toBe(LOADING);
    await wait(1);
    expect(clean(status())).toBe(SLOW);
  });

  it("gives up on a request that never answers", async () => {
    server = { hangs: true };
    await open();
    await wait(64_999);
    expect(clean(status())).toBe(SLOW);
    await wait(1);
    expectNoList(UNREACHABLE);
  });

  it("keeps the two status regions from the first paint, so their changes are announced", async () => {
    render(<Page />);
    const [first, second] = [status(), sortLine()];
    expect(second.getAttribute("role")).toBe("status");
    await wait();
    expect(status()).toBe(first);
    expect(sortLine()).toBe(second);
    server = { status: 503, body: { reason: "off" } };
    await wait(MINUTE);
    expect(status()).toBe(first);
    expect(clean(first)).toBe(OFF);
  });
});

describe("the loaded page", () => {
  it("counts the plans and says when the Province's list was read", async () => {
    server = listReply([plan(), plan(), plan()]);
    await open();
    expect(clean(status())).toBe(
      "3 logging and road plans in BC are open for comment. We last checked the Province's list today at 2:10 pm.",
    );
    expect(clean(status().querySelector("b"))).toBe("3");
    expect(paragraph(`${EXPLANATION} ${LISTS}`)).toBeTruthy();
    expect(clean(sortLine())).toBe(BY_DEADLINE);
    expect(paragraph(GEOCODER)).toBeTruthy();
    expect(clean(document.querySelector("label"))).toBe("Your town");
    expect(input()!.placeholder).toBe("Search a town or place in BC");
    expect(input()!.getAttribute("enterkeyhint")).toBe("search");
    expect(paragraph(DATES)).toBeTruthy();
    expect(paragraph(NOT_HERE)).toBeTruthy();
    expect(paragraph(WHO)).toBeTruthy();
    expect(all("section h2")).toContain("What makes a comment useful");
    for (const text of USEFUL) expect(paragraph(text)).toBeTruthy();
    expect(link("\u2190 OpenCanopy")?.getAttribute("href")).toBe("/");
    expect(link("What makes a comment useful")?.getAttribute("href")).toBe("#useful");
    expect(document.getElementById("useful")?.tagName).toBe("H2");
    expect(link("What makes a comment useful")?.closest("nav")).toBeNull();
  });

  it("uses the singular for one plan", async () => {
    await open();
    expect(clean(status())).toBe(
      "1 logging or road plan in BC is open for comment. We last checked the Province's list today at 2:10 pm.",
    );
  });

  it.each([
    [1, "We left out 1 plan because its record had no name or number."],
    [3, "We left out 3 plans because their records had no name or number."],
  ])("says when %i record could not be read", async (setAside, sentence) => {
    server = listReply([plan()], { setAside });
    await open();
    expect(paragraph(sentence)).toBeTruthy();
    expect(status().contains(paragraph(sentence)!)).toBe(true);
  });

  it("reads a row as the Province records it", async () => {
    server = listReply([
      plan({ id: 90688, name: "<b>MADE UP</b> CREEK", licensee: "INVENTED PRODUCTS (2027) LTD.", district: "Selkirk" }),
    ]);
    await open();
    expect(headings()).toEqual(["Comment by January 3, 11:59 pm, with 8 days left"]);
    expect(names()).toEqual(["<b>MADE UP</b> CREEK · FOM 90688"]);
    expect(document.querySelector("h3 b")).toBeNull();
    expect(paragraph("Proposed by INVENTED PRODUCTS (2027) LTD.")).toBeTruthy();
    expect(paragraph("Selkirk district")).toBeTruthy();
    const record = link("Official record")!;
    expect(record.getAttribute("href")).toBe("https://fom.nrs.gov.bc.ca/public/projects?id=90688#details");
    expect(record.getAttribute("target")).toBe("_blank");
    expect(record.getAttribute("rel")).toContain("noopener");
    const map = link("This area on our map (the plan itself is not drawn there)")!;
    expect(map.getAttribute("href")).toBe(`/map#lat=${north(100)[1]}&lng=-122&z=11`);
    expect(map.getAttribute("target")).toBeNull();
  });

  it("ties the dot before a plan number to the name, so no line starts with it", async () => {
    server = listReply([plan({ id: 90688, name: "Sample Lake" })]);
    await open();
    expect(document.querySelector("h3")!.textContent).toBe("Sample Lake\u00a0\u00b7 FOM 90688");
  });

  it("names each link with its plan for a screen reader, not in the words shown", async () => {
    server = listReply([plan({ id: 90688, name: "Sample Lake" })]);
    await open();
    for (const text of ["Official record", "This area on our map (the plan itself is not drawn there)"]) {
      const anchor = link(text)!;
      const label = anchor
        .getAttribute("aria-labelledby")!
        .split(" ")
        .map((id) => clean(document.getElementById(id)))
        .join(" ");
      expect(label).toBe(`${text} Sample Lake · FOM 90688`);
      expect(clean(anchor)).not.toContain("Sample Lake");
    }
  });

  it("leaves out a holder or district it does not have, rather than saying unknown", async () => {
    server = listReply([plan({ licensee: null, district: null })]);
    await open();
    expect(mainText()).not.toMatch(/Proposed by|district|unknown/i);
    expect(link("Official record")).toBeTruthy();
  });

  it("explains a Timber Sales Manager once, at the first such plan shown", async () => {
    server = listReply([
      plan({ name: "Late", closedDate: "2027-01-20", licensee: "TIMBER SALES MANAGER EXAMPLE COAST", point: north(1) }),
      plan({ name: "Soon", closedDate: "2027-01-02", licensee: "Timber Sales Manager Invented", point: north(300) }),
    ]);
    await open();
    const holders = () => [...document.querySelectorAll("li")].filter((li) => clean(li).includes(TIMBER));
    expect(holders().map((li) => clean(li.querySelector("h3")).split(" ·")[0])).toEqual(["Soon"]);
    expect(paragraph(TIMBER)!.previousElementSibling).toBe(paragraph("Proposed by Timber Sales Manager Invented"));
    await chooseTown();
    expect(holders().map((li) => clean(li.querySelector("h3")).split(" ·")[0])).toEqual(["Late"]);
  });
});

// ── Order ───────────────────────────────────────────────────

describe("sorted by deadline", () => {
  it("puts the soonest first, shares a heading between plans of one day, and ends with the undated", async () => {
    server = listReply([
      at("Third", "2027-01-20", 10),
      at("NoDateA", null, 20),
      at("First", "2026-12-28", 30),
      at("SecondA", "2027-01-04", 40),
      at("NoDateB", null, 50),
      at("SecondB", "2027-01-04", 60),
    ]);
    await open();
    expect(names().map((n) => n.split(" ·")[0])).toEqual([
      "First",
      "SecondA",
      "SecondB",
      "Third",
      "NoDateA",
      "NoDateB",
    ]);
    expect(headings()).toEqual([
      "Comment by December 27, 11:59 pm, with 1 day left",
      "Comment by January 3, 11:59 pm, with 8 days left",
      "Comment by January 19, 11:59 pm, with 24 days left",
      NO_DEADLINE,
      NO_DEADLINE,
    ]);
    expect([...document.querySelectorAll("section[aria-labelledby] ul")].map((ul) => ul.children.length)).toEqual([
      1, 2, 1, 1, 1,
    ]);
    for (const ul of document.querySelectorAll("section[aria-labelledby] ul")) {
      expect(ul.getAttribute("role")).toBe("list");
    }
  });

  it("says how many have no deadline, one or several, and that they are at the end", async () => {
    server = listReply([at("Dated", "2027-01-04", 1), at("NoDate", null, 2)]);
    await open();
    expect(
      paragraph(
        "1 plan is listed without a deadline because we could not read it from the Province's record. It is at the end of the list.",
      ),
    ).toBeTruthy();
    server = listReply([at("Dated", "2027-01-04", 1), at("A", null, 2), at("B", null, 3)]);
    await wait(MINUTE);
    expect(
      paragraph(
        "2 plans are listed without a deadline because we could not read it from the Province's record. They are at the end of the list.",
      ),
    ).toBeTruthy();
  });

  it("says nothing of missing deadlines when none are missing", async () => {
    await open();
    expect(mainText()).not.toMatch(/without a deadline/);
  });

  it("keeps a plan whose closing date is not a date, as one with no deadline", async () => {
    server = listReply([at("Garbled", "soon", 1), at("Dated", "2027-01-04", 2)]);
    await open();
    expect(names().map((n) => n.split(" ·")[0])).toEqual(["Dated", "Garbled"]);
    expect(headings()[1]).toBe(NO_DEADLINE);
  });

  it("says where the map link would be that there is no location", async () => {
    server = listReply([at("Nowhere", "2027-01-04", null)]);
    await open();
    expect(paragraph(NO_LOCATION)).toBeTruthy();
    expect(document.querySelector('a[href^="/map"]')).toBeNull();
  });
});

describe("sorted by distance from a town", () => {
  const rows = () => [
    at("Far", "2026-12-28", 1085),
    at("Unplaced", "2026-12-27", null),
    at("NearLate", "2027-01-20", 2),
    at("Middle", "2027-01-04", 36),
    at("NearUndated", null, 1),
    at("NearSoon", "2026-12-30", 4.9),
    at("MiddleSoon", "2027-01-02", 34),
  ];

  it("heads each distance to the nearest 5 km, nearest first, soonest first within it", async () => {
    server = listReply(rows());
    await open();
    await chooseTown();
    expect(clean(sortLine())).toBe(BY_DISTANCE);
    expect(headings()).toEqual([
      "under 5 km from Exampleville",
      "about 35 km from Exampleville",
      "about 1,085 km from Exampleville",
      NO_LOCATION,
    ]);
    expect(names().map((n) => n.split(" ·")[0])).toEqual([
      "NearSoon",
      "NearLate",
      "NearUndated",
      "MiddleSoon",
      "Middle",
      "Far",
      "Unplaced",
    ]);
  });

  it("moves the deadline into each row, under the name and above the holder", async () => {
    server = listReply([at("Soon", "2026-12-28", 10), at("Today", "2026-12-27", 20), at("NoDate", null, 30)]);
    await open();
    await chooseTown();
    const rowsShown = [...document.querySelectorAll("li")].map((li) => [...li.children].slice(1, 3).map(clean));
    expect(rowsShown).toEqual([
      ["Comment by December 27, 11:59 pm, with 1 day left", "Proposed by EXAMPLE TIMBER LTD."],
      [LAST_DAY, "Proposed by EXAMPLE TIMBER LTD."],
      [NO_DEADLINE, "Proposed by EXAMPLE TIMBER LTD."],
    ]);
  });

  it("says an unplaced plan has no location once, in the heading only", async () => {
    server = listReply([at("Placed", "2027-01-04", 10), at("Unplaced", "2027-01-04", null)]);
    await open();
    await chooseTown();
    expect(mainText().split(NO_LOCATION)).toHaveLength(2);
    expect(document.querySelectorAll('a[href^="/map"]')).toHaveLength(1);
  });

  it("drops the line about the end of the list, since undated plans are placed by distance", async () => {
    server = listReply([at("NoDate", null, 1), at("Dated", "2027-01-04", 50)]);
    await open();
    await chooseTown();
    expect(
      paragraph("1 plan is listed without a deadline because we could not read it from the Province's record."),
    ).toBeTruthy();
    expect(mainText()).not.toContain("end of the list");
  });

  it("goes back to deadline order when the box is cleared", async () => {
    server = listReply([at("FarSoon", "2026-12-28", 500), at("NearLate", "2027-01-20", 1)]);
    await open();
    await chooseTown();
    expect(names().map((n) => n.split(" ·")[0])).toEqual(["NearLate", "FarSoon"]);
    fireEvent.click(document.querySelector('button[aria-label="Clear search"]')!);
    await wait();
    expect(clean(sortLine())).toBe(BY_DEADLINE);
    expect(names().map((n) => n.split(" ·")[0])).toEqual(["FarSoon", "NearLate"]);
    expect(input()!.value).toBe("");
  });

  it("leaves the list and the sort line alone when a place is not found", async () => {
    server = listReply(rows());
    await open();
    await chooseTown();
    const order = names();
    geocoded = [];
    await type("Exampelton");
    expect(mainText()).toContain(
      "No place by that name was found in BC. Check the spelling or try the nearest larger town.",
    );
    expect(names()).toEqual(order);
    expect(clean(sortLine())).toBe(BY_DISTANCE);
  });

  it("says when the search itself failed", async () => {
    await open();
    geocoded = "fails";
    await type("Exampleville");
    expect(mainText()).toContain("Search failed. Try again.");
    expect(clean(sortLine())).toBe(BY_DEADLINE);
  });

  it.each([
    ["smooth", []],
    ["auto", [STILL]],
  ])("scrolls to the search box once a town is chosen (%s)", async (behavior, extra) => {
    media = new Set([...DESKTOP, ...extra]);
    await open();
    await chooseTown();
    expect(scrolls).toHaveLength(1);
    expect(scrolls[0].options).toEqual({ block: "start", behavior });
    expect(scrolls[0].element.contains(input())).toBe(true);
  });

  it("lifts the box above the keyboard when it is focused on a phone, and not on a wide screen", async () => {
    await open();
    act(() => input()!.focus());
    expect(scrolls).toHaveLength(1);
    cleanup();
    scrolls = [];
    media = new Set(DESKTOP);
    await open();
    act(() => input()!.focus());
    expect(scrolls).toHaveLength(0);
  });
});

// ── Where the notes sit ─────────────────────────────────────

describe("the notes about dates and missing deadlines", () => {
  const rows = () => [at("First", "2026-12-28", 10), at("Second", "2027-01-04", 20), at("NoDate", null, 30)];
  const sections = () => [...document.querySelectorAll("section[aria-labelledby]")];
  const notice = () =>
    [...document.querySelectorAll("p")].find((p) => clean(p).includes("listed without a deadline"))!;

  it("on a narrow screen leaves the first plan next to the search box", async () => {
    server = listReply(rows());
    await open();
    const [first, second, undated] = sections();
    const dates = paragraph(DATES)!;
    expect(before(paragraph(GEOCODER)!, first)).toBe(true);
    expect(before(first, dates) && before(dates, second)).toBe(true);
    expect(before(second, notice()) && before(notice(), undated)).toBe(true);
    expect(notice().nextElementSibling).toBe(undated);
  });

  it("on a narrow screen sorted by town puts both after the first group", async () => {
    server = listReply(rows());
    await open();
    await chooseTown();
    const [first, second] = sections();
    expect(before(first, paragraph(DATES)!) && before(paragraph(DATES)!, notice())).toBe(true);
    expect(before(notice(), second)).toBe(true);
  });

  it("on a wide screen keeps both beside the list", async () => {
    media = new Set(DESKTOP);
    server = listReply(rows());
    await open();
    const column = paragraph(GEOCODER)!.parentElement!;
    expect(column.contains(paragraph(DATES)!)).toBe(true);
    expect(column.contains(notice())).toBe(true);
    expect(column.contains(sections()[0])).toBe(false);
    expect(mainText().split(DATES)).toHaveLength(2);
    expect(mainText().split("listed without a deadline")).toHaveLength(2);
  });
});

// ── The last day ────────────────────────────────────────────

describe.each(["Pacific/Auckland", "America/Toronto", "Europe/London"])(
  "around midnight in BC, from a browser in %s",
  (zone) => {
    let previous: string | undefined;
    beforeEach(() => {
      previous = process.env.TZ;
      process.env.TZ = zone;
    });
    afterEach(() => {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    });

    // Closed date January 4: the last day is January 3, BC midnight at 07:00Z.
    const load = async (instant: string) => {
      vi.setSystemTime(Date.parse(instant));
      server = listReply([at("Closing", "2027-01-04", 10), at("Staying", "2027-01-09", 20)]);
      await open();
    };

    it("runs away from BC time", () => {
      expect(new Date(Date.parse("2027-01-04T07:00:00Z")).getTimezoneOffset()).not.toBe(420);
    });

    it("counts one day left, then the last day", async () => {
      await load("2027-01-03T06:59:00Z");
      expect(headings()[0]).toBe("Comment by January 3, 11:59 pm, with 1 day left");
      await wait(MINUTE);
      expect(headings()[0]).toBe(LAST_DAY);
    });

    it("drops the row at midnight itself, and the count with it", async () => {
      await load("2027-01-04T06:59:30Z");
      expect(headings()[0]).toBe(LAST_DAY);
      expect(clean(status())).toContain("2 logging and road plans");
      // Out of view, so no minute's re-ask can be what drops it.
      visibility = "hidden";
      await wait(29_999);
      expect(names()).toHaveLength(2);
      await wait(1);
      expect(names().map((n) => n.split(" ·")[0])).toEqual(["Staying"]);
      expect(clean(status())).toContain("1 logging or road plan in BC");
    });
  },
);

// ── Age ─────────────────────────────────────────────────────

describe("the age of the list", () => {
  const loadAged = async (ageMs: number) => {
    server = listReply([plan({ closedDate: "2027-02-01" })], { checkedAt: new Date(NOW - ageMs).toISOString() });
    await open();
  };
  const COUNT = "1 logging or road plan in BC is open for comment. We last checked the Province's list ";

  it.each([
    [4 * HOUR, "today at 10:10 am."],
    [4 * HOUR + MINUTE, "today at 10:09 am, 4 hours ago."],
    [5 * HOUR + 5 * MINUTE, "today at 9:05 am, 5 hours ago."],
    [2 * HOUR + 10 * MINUTE, "today at 12:00 pm."],
    [14 * HOUR + 10 * MINUTE, "today at 12:00 am, 14 hours ago."],
    [17 * HOUR + 5 * MINUTE, "yesterday at 9:05 pm, 17 hours ago."],
    [24 * HOUR, "yesterday at 2:10 pm, 24 hours ago."],
  ])("after %i ms reads %s", async (age, ending) => {
    await loadAged(age);
    expect(clean(status())).toBe(COUNT + ending);
  });

  it("shows no list once it is more than a day old", async () => {
    await loadAged(24 * HOUR + 1);
    expectNoList(UNREACHABLE);
  });

  it("takes a held list down when it passes a day old with no newer one", async () => {
    await loadAged(23 * HOUR + 59 * MINUTE);
    expect(names()).toHaveLength(1);
    server = { fails: true };
    await wait(MINUTE);
    expect(names()).toHaveLength(1);
    await wait(MINUTE);
    expectNoList(UNREACHABLE);
  });
});

// ── Down ────────────────────────────────────────────────────

describe("when there is no list to show", () => {
  it.each([
    ["switched off", { status: 503, body: { reason: "off" } }, OFF],
    ["switch unreadable", { status: 503, body: { reason: "switch-unreadable" } }, OFF],
    ["unavailable", { status: 503, body: { reason: "unavailable" } }, UNREACHABLE],
    ["rate limited", { status: 429, body: "slow down" }, UNREACHABLE],
    ["no network", { fails: true }, UNREACHABLE],
    ["an empty list", { status: 200, body: { checkedAt: new Date(NOW).toISOString(), rows: [] } }, UNREACHABLE],
    ["not a list", { status: 200, body: "<!doctype html>" }, UNREACHABLE],
  ] as [string, Reply, string][])("%s: says so and shows nothing of a list", async (_name, reply, message) => {
    server = reply;
    await open();
    expectNoList(message);
  });

  it("switched off while open replaces the list within a minute, and comes back without the town", async () => {
    server = listReply([at("Only", "2027-01-04", 10)]);
    await open();
    await chooseTown();
    server = { status: 503, body: { reason: "off" } };
    await wait(MINUTE);
    expectNoList(OFF);
    server = listReply([at("Only", "2027-01-04", 10)]);
    await wait(MINUTE);
    expect(names()).toHaveLength(1);
    expect(clean(sortLine())).toBe(BY_DEADLINE);
    expect(input()!.value).toBe("");
    expect(headings()).toEqual(["Comment by January 3, 11:59 pm, with 8 days left"]);
  });

  it("keeps the list it holds through a re-ask that fails", async () => {
    await open();
    for (const reply of [{ fails: true }, { status: 503, body: { reason: "unavailable" } }] as Reply[]) {
      server = reply;
      await wait(MINUTE);
      expect(names()).toHaveLength(1);
      expect(mainText()).not.toContain(UNREACHABLE);
    }
  });

  it("says unreachable, never none, when the last plan's day passes while open", async () => {
    vi.setSystemTime(Date.parse("2027-01-04T06:59:00Z"));
    server = listReply([plan({ closedDate: "2027-01-04" })]);
    await open();
    expect(names()).toHaveLength(1);
    await wait(MINUTE);
    expectNoList(UNREACHABLE);
  });
});

// ── Asking again ────────────────────────────────────────────

describe("asking again", () => {
  it("asks once on arrival and then each minute while in view", async () => {
    await open();
    expect(listCalls()).toBe(1);
    await wait(MINUTE - 1);
    expect(listCalls()).toBe(1);
    await wait(1);
    expect(listCalls()).toBe(2);
    await wait(2 * MINUTE);
    expect(listCalls()).toBe(4);
  });

  it("does not ask while out of view, and asks at once on return", async () => {
    await open();
    visibility = "hidden";
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await wait(5 * MINUTE);
    expect(listCalls()).toBe(1);
    visibility = "visible";
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await wait();
    expect(listCalls()).toBe(2);
  });

  it("asks again when the page is restored by Back, and not on an ordinary page show", async () => {
    await open();
    const show = (persisted: boolean) =>
      act(() => void window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted })));
    show(false);
    await wait();
    expect(listCalls()).toBe(1);
    show(true);
    await wait();
    expect(listCalls()).toBe(2);
  });

  it("does not start a second request while one is waiting", async () => {
    server = { hangs: true };
    await open();
    await wait(MINUTE);
    expect(listCalls()).toBe(1);
  });

  it("stops when the page is left", async () => {
    const view = await open();
    view.unmount();
    await wait(5 * MINUTE);
    expect(listCalls()).toBe(1);
  });
});

// ── The town stays here ─────────────────────────────────────

describe("the chosen town", () => {
  it("goes to the geocoder and nowhere else: no request, no address, no link", async () => {
    const pushed = vi.spyOn(window.history, "pushState");
    const replaced = vi.spyOn(window.history, "replaceState");
    const href = window.location.href;
    server = listReply([at("Only", "2027-01-04", 10)]);
    await open();
    await chooseTown();
    await wait(2 * MINUTE);
    const geocoder = fetches.filter((url) => url.startsWith("https://api.maptiler.com/geocoding/"));
    expect(geocoder).toHaveLength(1);
    expect(geocoder[0]).toContain("Exampleville");
    // Every other request is the bare address of the list.
    expect([...new Set(fetches.filter((url) => !geocoder.includes(url)))]).toEqual(["/api/comment-periods"]);
    const passed = vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/comment-periods");
    for (const [, init] of passed) expect(Object.keys(init ?? {})).toEqual(["signal"]);
    expect(window.location.href).toBe(href);
    expect(pushed).not.toHaveBeenCalled();
    expect(replaced).not.toHaveBeenCalled();
    for (const anchor of document.querySelectorAll("a")) {
      // Nor is any link centred on the town, which would give it away as surely as its name.
      expect(anchor.getAttribute("href")).not.toMatch(/Exampleville|lat=51&lng=-122/i);
    }
  });
});

// ── Keyboard ────────────────────────────────────────────────

describe("with a keyboard", () => {
  const two = [exampleville, { id: "t2", text: "Sampleton", place_type: ["place"], center: [-125, 55] }];
  const press = async (key: string) => {
    fireEvent.keyDown(input()!, { key });
    await wait();
  };

  it("Enter takes the first result when none is highlighted", async () => {
    geocoded = two;
    await open();
    await type("ville");
    await press("Enter");
    expect(clean(sortLine())).toBe(BY_DISTANCE);
    expect(input()!.value).toBe("Exampleville");
  });

  it("arrows choose a result and Enter takes it", async () => {
    geocoded = two;
    await open();
    await type("ville");
    await press("ArrowDown");
    await press("ArrowDown");
    await press("Enter");
    expect(input()!.value).toBe("Sampleton");
    expect(clean(sortLine())).toContain("Sorted by distance from Sampleton,");
  });

  it("Enter straight after more typing searches again rather than take a result for the old words", async () => {
    await open();
    await type("Examp");
    geocoded = two.slice(1);
    fireEvent.change(input()!, { target: { value: "Sampleton" } });
    await press("Enter");
    expect(clean(sortLine())).toBe(BY_DEADLINE);
    expect(all('[role="option"]')[0]).toContain("Sampleton");
    await press("Enter");
    expect(clean(sortLine())).toContain("from Sampleton,");
    // The search that was still waiting must not reopen the list.
    await wait(1_000);
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it("clearing drops a search still on its way, so the list does not reopen", async () => {
    await open();
    await type("Examp");
    fireEvent.change(input()!, { target: { value: "Exampl" } });
    fireEvent.click(document.querySelector('button[aria-label="Clear search"]')!);
    await wait(1_000);
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(input()!.value).toBe("");
  });

  it("tabbing out of the search closes its results", async () => {
    await open();
    await type("Examp");
    expect(document.querySelector('[role="listbox"]')).toBeTruthy();
    fireEvent.blur(input()!, { relatedTarget: link("Official record") });
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it("reaches back link, in-page link, box, clear, two links a plan, then the footer", async () => {
    server = listReply([plan(), plan()]);
    await open();
    await chooseTown();
    const stops = [...document.querySelectorAll<HTMLElement>("a[href], button, input, [tabindex]")]
      .filter((element) => !element.closest("footer"))
      .map((element) => element.getAttribute("aria-label") ?? (element.tagName === "INPUT" ? "box" : clean(element)));
    const map = "This area on our map (the plan itself is not drawn there)";
    expect(stops).toEqual([
      "\u2190 OpenCanopy",
      "What makes a comment useful",
      "box",
      "Clear search",
      "Official record",
      map,
      "Official record",
      map,
    ]);
    expect(document.querySelector('[tabindex="-1"]')).toBeNull();
    expect(before(document.querySelector("main")!, document.querySelector("footer")!)).toBe(true);
  });

  it("reads by heading as page, group, plan, plan, group, plan", async () => {
    server = listReply([
      at("A", "2026-12-28", 1),
      at("B", "2026-12-28", 2),
      at("C", "2027-01-04", 3),
    ]);
    await open();
    const outline = [...document.querySelectorAll("h1, h2, h3")].map((h) => h.tagName);
    expect(outline).toEqual(["H1", "H2", "H3", "H3", "H2", "H3", "H2"]);
  });
});

// ── As built, footer, metadata ──────────────────────────────

describe("the built page, without JavaScript", () => {
  const built = () => new DOMParser().parseFromString(renderToStaticMarkup(<Page />), "text/html");

  it("carries the message and the Province's address for a browser that runs no script", () => {
    const markup = renderToStaticMarkup(<Page />);
    const noscript = /<noscript>([\s\S]*?)<\/noscript>/.exec(markup)![1];
    expect(noscript).toContain(
      "This list needs JavaScript to load. Every open plan is also on the Province&#x27;s Forest Operations Map site.",
    );
    expect(noscript).toContain('href="https://fom.nrs.gov.bc.ca/public/projects"');
    expect(noscript).toContain(PORTAL);
    expect(built().querySelector("h1")?.textContent).toBe("Logging plans open for comment");
  });

  it("sets the message and the button in the same box as the other outages", () => {
    const markup = renderToStaticMarkup(<Page />);
    const noscript = /<noscript>([\s\S]*?)<\/noscript>/.exec(markup)![1];
    const [box, ...rest] = new DOMParser().parseFromString(noscript, "text/html").body.children;
    expect(rest).toEqual([]);
    expect(box.tagName).toBe("DIV");
    expect([...box.children].map((child) => child.tagName)).toEqual(["P", "A"]);
  });

  it("holds no count and no list", () => {
    const text = built().body.textContent!;
    expect(text).toContain(LOADING);
    expect(text).not.toContain("open for comment. We last");
    expect(text).not.toContain(DATES);
    expect(built().querySelector("h3")).toBeNull();
  });
});

describe("footer and metadata", () => {
  it("leaves out the open-licence sentence and keeps the rest", async () => {
    await open();
    const footer = document.querySelector("footer")!;
    expect(footer.textContent).not.toContain("Open Government Licence");
    expect(clean(footer)).toContain("Not affiliated with or endorsed by the Province of British Columbia.");
  });

  it("names itself to search engines and link previews", () => {
    const title = "Logging plans open for comment | OpenCanopy";
    const description =
      "Logging and road plans in BC that are open for public comment, with the last day to comment on each and a link to the official record.";
    expect(metadata).toEqual({
      title,
      description,
      alternates: { canonical: "/comment" },
      openGraph: { title, description, url: "/comment", type: "website", locale: "en_CA", siteName: "OpenCanopy" },
      twitter: { card: "summary_large_image", title, description },
    });
  });
});
