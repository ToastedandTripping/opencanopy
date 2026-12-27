/**
 * GET /api/comment-periods: BC logging and road plans open for public comment.
 *
 * One refresh is one call to the Province's portal for the list of open plans and
 * one for each plan's record, so one copy is shared by every visitor. Netlify's
 * durable cache holds the reply. Behind it, the last good list and a hold on
 * calling the portal live in Netlify Blobs, in a store belonging to the whole
 * site: every deploy, old or draft, serves the same list. A new deploy starts
 * with an empty cache, and that alone starts no refresh.
 *
 * Only the published deploy takes the hold, calls the portal or writes the list.
 * Old deploys and drafts stay reachable, and their code must not decide what the
 * published one serves.
 *
 * The hold is what limits the calls, however the portal behaves. It is taken with
 * a conditional write before the portal is called, so that only one refresh runs
 * at a time, and then reset to last as long as the attempt's calls are worth.
 *
 * TO MONITOR THIS, check the reason and the age of `checkedAt`, not the status
 * alone: a cache in front can go on answering 200 with a list after the function
 * has stopped being able to.
 *  - 503 is healthy only when `reason` is "off".
 *  - 200 is healthy only when `checkedAt` is less than four hours old.
 * Check at least every 15 minutes and alarm on two failures in a row: after a
 * quiet spell, the first reply can be an old cached one that is being replaced.
 *
 * `node scripts/comment-feed.mjs off` takes the list down: it sets the switch
 * read here, removes the stored list and purges the cache tag every reply carries.
 */

import { getDeployStore, getStore, type Store } from "@netlify/blobs";
import type { Config, Context } from "@netlify/functions";
import { createPortalClient } from "../../src/lib/comment-periods/portal";
import { refresh } from "../../src/lib/comment-periods/refresh";
import type { CommentPeriodsList, CommentPeriodsUnavailable } from "../../src/lib/comment-periods/types";

/**
 * To try the function on a draft, which is not published: set this true in a
 * throwaway local build, deploy that one draft, and delete the draft afterwards.
 * The build then keeps its switch, hold and list in the draft's own store and
 * refreshes there; the site's store is not opened. Never commit it true.
 */
export const TRIAL = false;

const PORTAL = {
  base: "https://fom.nrs.gov.bc.ca/api",
  userAgent: "opencanopy.ca",
  callTimeoutMs: 8_000,
  budgetMs: 45_000,
  maxBytes: 5 * 1024 * 1024,
};

// Netlify stops the function at 60 s. Every wait here ends before then.
const FUNCTION_MS = 58_000;
// The Blobs client tries a failed request again after 5 s, up to five times. This
// leaves room for one of those, so that a brief failure is not counted as one.
const STORE_TIMEOUT_MS = 8_000;
// Kept back from the portal for what follows a refresh: two rounds of store
// calls, each with room for a second try.
const AFTER_REFRESH_MS = 13_000;

// scripts/comment-feed.mjs uses the same five names.
const STORE = "comment-feed";
const SWITCH_KEY = "switch";
const HOLD_KEY = "hold";
const LIST_KEY = "list";
const CACHE_TAG = "comment-periods";

// The shape of the stored list. Raise it when that changes, so that a deploy
// ignores a list it cannot read. The hold has no version: every deploy, whatever
// its age, must go on honouring it.
const LIST_FORMAT = 1;

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const LIST_FAILED_MS = 10 * MINUTE_MS;
// A good list lasts three hours.
const REFRESHES_A_DAY = 8;
// The hold taken before a refresh, which stands if the refresh never reports
// back (the function stopped part way). Its cost is then unknown, so it is priced
// at the most an attempt can spend, every call tried twice: four a day.
const UNREPORTED_MS = DAY_MS / (REFRESHES_A_DAY / 2);
// No hold is taken or reset for longer than that. One further ahead, allowing for
// clocks that differ a little, was not set by this and is ignored.
const FURTHEST_HOLD_MS = UNREPORTED_MS + MINUTE_MS;

/** How long the CDN may keep a list, and then serve it while asking for another, in seconds. */
const FRESH = { keep: 10_800, stale: 75_600 };
const STORED = { keep: 60, stale: 3_540 };

const BROWSER_CACHE = "public, max-age=0, must-revalidate";
const UNCACHED = { "Cache-Control": "no-store" };

function reply(status: number, body: string, cacheHeaders: Record<string, string>): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Netlify-Cache-Tag": CACHE_TAG, ...cacheHeaders },
  });
}

function unavailable(status: number, reason: CommentPeriodsUnavailable["reason"]): Response {
  return reply(status, JSON.stringify({ reason }), UNCACHED);
}

/** A list, which no cache may go on serving once it is a day old. */
function listReply(list: CommentPeriodsList, age: typeof FRESH): Response {
  const left = Math.max(0, Math.floor((Date.parse(list.checkedAt) + DAY_MS - Date.now()) / 1000));
  const keep = Math.min(age.keep, left);
  const stale = Math.min(age.stale, left - keep);
  return reply(200, JSON.stringify(list), {
    "Netlify-CDN-Cache-Control": `public, durable, max-age=${keep}, stale-while-revalidate=${stale}`,
    "Cache-Control": BROWSER_CACHE,
  });
}

type OpenStore = (fetch: typeof globalThis.fetch) => Store;

/** The store a request uses, and when its calls must be over. */
interface Reach {
  open: OpenStore;
  deadline: number;
}

const siteStore: OpenStore = (fetch) => getStore({ name: STORE, consistency: "strong", fetch });

/** A store that one deploy has to itself. getStore, given a name, would open the site's. */
const deployStore =
  (deployID: string): OpenStore =>
  (fetch) =>
    getDeployStore({ name: STORE, deployID, consistency: "strong", fetch });

/**
 * One store call, given up on after STORE_TIMEOUT_MS or at the deadline. Giving
 * up also cancels it: the client's later tries are refused, so that nothing is
 * written after the function has moved on.
 */
async function inStore<T>({ open, deadline }: Reach, work: (store: Store) => Promise<T>): Promise<T> {
  const limit = Math.min(STORE_TIMEOUT_MS, deadline - Date.now());
  if (limit <= 0) throw new Error("timed out");
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const givenUp = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      abort.abort();
      reject(new Error("timed out"));
    }, limit);
  });
  const cancellable: typeof fetch = async (input, init) => {
    abort.signal.throwIfAborted();
    return fetch(input, { ...init, signal: abort.signal });
  };
  try {
    return await Promise.race([work(open(cancellable)), givenUp]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Off unless the store plainly says otherwise. A switch that cannot be read takes
 * the list down too, under its own name, so that a monitor can tell it from one
 * somebody turned off.
 */
async function readSwitch(reach: Reach): Promise<"on" | "off" | "switch-unreadable"> {
  try {
    // Asked for as text: left unsaid, the library's types promise an ArrayBuffer.
    const value = await inStore(reach, (store) => store.get(SWITCH_KEY, { type: "text" }));
    // Never set reads null.
    return value === null || value === "on" ? "on" : "off";
  } catch (error) {
    console.error(`comment-periods: switch unreadable, list withheld (${String(error)})`);
    return "switch-unreadable";
  }
}

/** The hold this request took. */
interface Claim {
  etag?: string;
}

const readHold = (reach: Reach) => inStore(reach, (store) => store.getWithMetadata(HOLD_KEY, { type: "json" }));

/** Whether a hold that reads `until` still holds. */
function inForce(until: number): boolean {
  const ahead = until - Date.now();
  if (ahead <= FURTHEST_HOLD_MS) return ahead > 0;
  console.error("comment-periods: hold set further ahead than any real one, ignored");
  return false;
}

/**
 * Takes the hold, so that this request and no other may call the portal; null if
 * it is someone else's. The write succeeds only if the hold is still as it was
 * read, so of several requests arriving together one wins.
 */
async function claimPortal(reach: Reach): Promise<Claim | null> {
  const held = await readHold(reach);
  if (held && inForce(held.data?.until)) return null;
  // Without its tag the write below would not be conditional.
  if (held && !held.etag) throw new Error("the hold has no etag");

  const by = crypto.randomUUID();
  let failure: unknown;
  try {
    const written = await inStore(reach, (store) =>
      store.setJSON(
        HOLD_KEY,
        { until: Date.now() + UNREPORTED_MS, by },
        held ? { onlyIfMatch: held.etag! } : { onlyIfNew: true },
      ),
    );
    if (written.modified) return { etag: written.etag };
  } catch (error) {
    failure = error;
  }

  // A write can land and its answer be lost. The client then sends it again and
  // is refused, so look at whose hold it is before leaving it with nobody.
  const now = await readHold(reach);
  if (now?.data?.by === by) return { etag: now.etag };
  if (failure) throw failure;
  // Another request getting there first is ordinary. A store that will not accept
  // the tag it gave would otherwise stop every refresh without a word.
  if (held) {
    const taker = now?.data?.until === held.data?.until ? "nobody else took it" : "another request took it";
    console.error(`comment-periods: claim on an expired hold refused, ${taker}`);
  }
  return null;
}

/** Resets the hold this request took, and no newer one. */
async function resetHold(claim: Claim, rest: number, reach: Reach): Promise<void> {
  try {
    await inStore(reach, (store) =>
      store.setJSON(HOLD_KEY, { until: Date.now() + rest }, claim.etag ? { onlyIfMatch: claim.etag } : {}),
    );
  } catch (error) {
    console.error(`comment-periods: hold not reset, the longer one stands (${String(error)})`);
  }
}

/**
 * How long to leave the portal alone after an attempt. A list of plans that
 * will not do costs two calls at most. Once records have been asked for, the
 * attempt is priced: a day holds as many attempts of that cost as fit in a
 * healthy day's calls, never more than eight, spread evenly.
 */
function restMs(calls: number, records: number): number {
  if (records === 0) return LIST_FAILED_MS;
  const healthyDay = REFRESHES_A_DAY * (1 + records);
  const attempts = Math.max(1, Math.floor(healthyDay / calls));
  return Math.min(UNREPORTED_MS, DAY_MS / Math.min(REFRESHES_A_DAY, attempts));
}

/** The stored list, unless it cannot be had or read, has no rows or is over a day old. */
async function storedList(reach: Reach): Promise<CommentPeriodsList | null> {
  try {
    const text = await inStore(reach, (store) => store.get(LIST_KEY, { type: "text" }));
    if (text === null) return null;
    const stored = JSON.parse(text);
    if (stored?.format !== LIST_FORMAT) return null;
    const list = stored.list as CommentPeriodsList;
    // Never a list of none: the page must not read it as "nothing is planned".
    if (!Array.isArray(list.rows) || list.rows.length === 0) return null;
    return Date.now() - Date.parse(list.checkedAt) < DAY_MS ? list : null;
  } catch (error) {
    console.error(`comment-periods: stored list unreadable (${String(error)})`);
    return null;
  }
}

async function storeList(list: CommentPeriodsList, reach: Reach): Promise<void> {
  try {
    await inStore(reach, (store) => store.setJSON(LIST_KEY, { format: LIST_FORMAT, list }));
  } catch (error) {
    console.error(`comment-periods: list not stored (${String(error)})`);
  }
}

async function removeList(reach: Reach): Promise<void> {
  try {
    await inStore(reach, (store) => store.delete(LIST_KEY));
  } catch (error) {
    console.error(`comment-periods: stored list not removed (${String(error)})`);
  }
}

async function storedListOrNothing(reach: Reach): Promise<Response> {
  const list = await storedList(reach);
  return list ? listReply(list, STORED) : unavailable(503, "unavailable");
}

async function answer(req: Request, context: Context, trial: boolean): Promise<Response> {
  // Netlify keys its cache on the query string, so each new one would reach the function.
  if (new URL(req.url).search !== "") return unavailable(400, "unavailable");
  const reach: Reach = {
    open: trial ? deployStore(context.deploy?.id) : siteStore,
    deadline: Date.now() + FUNCTION_MS,
  };
  const before = await readSwitch(reach);
  if (before !== "on") return unavailable(503, before);

  // Anything but a plain yes, silence included, is a no.
  const published = context.deploy?.published === true;
  if (!published && !trial) {
    const list = await storedList(reach);
    if (list) return listReply(list, STORED);
    console.log(`comment-periods: deploy=${context.deploy?.id} is not published, and no stored list can be served`);
    return unavailable(503, "unavailable");
  }

  let claim: Claim | null = null;
  try {
    claim = await claimPortal(reach);
  } catch (error) {
    // With no way to limit the calls, none are made.
    console.error(`comment-periods: hold unavailable, portal not called (${String(error)})`);
  }
  if (!claim) return storedListOrNothing(reach);

  const started = Date.now();
  const portal = createPortalClient({
    ...PORTAL,
    budgetMs: Math.min(PORTAL.budgetMs, reach.deadline - started - AFTER_REFRESH_MS),
  });
  const outcome = await refresh(portal).catch((error) => ({
    ok: false as const,
    // Unforeseen: whatever was spent is priced as spent on records.
    records: portal.calls,
    repeated: 0,
    why: String(error),
    missingDetails: 0,
  }));

  const rest = restMs(portal.calls, outcome.records);
  const spent =
    `deploy=${context.deploy?.id} published=${context.deploy?.published} ` +
    `calls=${portal.calls} ms=${Date.now() - started} rest=${Math.round(rest / MINUTE_MS)}m repeated=${outcome.repeated}`;
  if (outcome.ok) {
    const { list } = outcome;
    console.log(
      `comment-periods: refreshed ${spent} rows=${list.total} missingDetails=${list.missingDetails} ` +
        `setAside=${list.setAside}`,
    );
  } else {
    console.error(`comment-periods: refresh failed ${spent} missingDetails=${outcome.missingDetails} why=${outcome.why}`);
  }

  // The hold is reset whatever the switch says by now: it limits calls and holds
  // none of the list.
  await Promise.all([outcome.ok ? storeList(outcome.list, reach) : null, resetHold(claim, rest, reach)]);

  // Read again, last: the switch may have gone off, and the cache been purged,
  // while the refresh ran. Reading after storing means that a list written after
  // the script removed the stored one is seen here and removed. If the switch
  // cannot be read, the list stays stored for when it can.
  const after = await readSwitch(reach);
  if (after === "off" && outcome.ok) await removeList(reach);
  if (after !== "on") return unavailable(503, after);

  return outcome.ok ? listReply(outcome.list, FRESH) : storedListOrNothing(reach);
}

/** The function as built with TRIAL at `trial`. */
export const commentPeriodsFor = (trial: boolean) => (req: Request, context: Context) => answer(req, context, trial);

export default function commentPeriods(req: Request, context: Context): Promise<Response> {
  return answer(req, context, TRIAL);
}

export const config: Config = {
  path: "/api/comment-periods",
  method: "GET",
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
