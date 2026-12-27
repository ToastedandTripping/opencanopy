#!/usr/bin/env node
/**
 * Takes the comment-period list down, or brings it back. No deploy.
 *
 *   node scripts/comment-feed.mjs off
 *   node scripts/comment-feed.mjs on
 *
 * Needs NETLIFY_SITE_ID (the Project ID), and one of two ways to reach Netlify:
 *
 *  - NETLIFY_AUTH_TOKEN (a personal access token), used directly; or
 *  - with no token set, the `netlify` command, installed, on the PATH and logged
 *    in. The script runs it and never reads its config or token file.
 *
 * `node --env-file=<file> scripts/comment-feed.mjs off` reads the variables from
 * a file kept out of git. Have them ready before they are needed.
 *
 * It writes the switch the function reads, removes the stored list ("off"),
 * purges the cache tag on every reply, then reads the live address until it
 * agrees. The switch, the list and the hold are one each for the whole site, so
 * turning the list off "on a draft" turns production off too. COMMENT_FEED_URL
 * picks the address that is read.
 *
 * "on" also lifts the function's hold on calling the Province, so that the list
 * can be fetched again at once. There is one hold, lifted once: each use may cost
 * the Province one refresh. A list left from before the switch went off is
 * removed first.
 *
 * If it cannot confirm, any new deploy also empties the CDN's cache.
 *
 * Through the command: `blobs:get`, `blobs:set` and `blobs:delete` on the site's
 * store, and `api purgeCache` for the tag. A written value is read back, because
 * the command can end with exit code 0 having written nothing. A switch that
 * fails or stops half way says what the live address is answering and exits
 * non-zero; so does "off" that leaves the stored list behind.
 *
 * In a checkout where the function has TRIAL set true, this never writes the
 * site's store: it needs a token, COMMENT_FEED_DEPLOY_ID and COMMENT_FEED_URL,
 * and switches that draft's own store. The `netlify` command cannot open a
 * deploy's store, so without a token nothing is changed. To switch the live list,
 * run it from a checkout where TRIAL is false.
 */

import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { stripVTControlCharacters } from "node:util";
import { getDeployStore, getStore } from "@netlify/blobs";

// netlify/functions/comment-periods.mts uses the same five names.
const STORE = "comment-feed";
const KEY = "switch";
const HOLD_KEY = "hold";
const LIST_KEY = "list";
const TAG = "comment-periods";

const LIVE_URL = "https://opencanopy.ca/api/comment-periods";
const PURGE_URL = "https://api.netlify.com/api/v1/purge";
// A tag may be purged twice in five seconds, so one purge each round stays inside it.
const ROUND_MS = 5_000;
const GIVE_UP_MS = 120_000;
// The Blobs client tries a failed request again after 5 s: room for two of those.
const STORE_TIMEOUT_MS = 12_000;
const TIMED_OUT = "the store did not answer";
// A netlify command starts up and looks the site up before it does anything.
const CLI_TIMEOUT_MS = 30_000;
const ROOT = fileURLToPath(new URL("..", import.meta.url));

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** True for anything but the committed line, so that a trial build cannot write the site's store. */
export const isTrial = (source) => !/^export const TRIAL = false;$/m.test(source);
const thisCheckoutIsATrial = () =>
  isTrial(readFileSync(new URL("../netlify/functions/comment-periods.mts", import.meta.url), "utf8"));

/**
 * One netlify command, as a list of arguments that no shell reads. Resolves with
 * what it printed; rejects with its own error line. The site goes in the
 * environment, the one place the blobs commands take it from.
 */
function netlify(args, siteID, env) {
  const childEnv = { ...env, NETLIFY_SITE_ID: siteID, FORCE_COLOR: "0" };
  delete childEnv.NETLIFY_AUTH_TOKEN;
  const options = { cwd: ROOT, env: childEnv, timeout: CLI_TIMEOUT_MS, killSignal: "SIGKILL" };
  return new Promise((resolve, reject) => {
    const child = execFile("netlify", args, options, (error, stdout, stderr) => {
      if (!error) return resolve(String(stdout));
      const printed = stripVTControlCharacters(String(stderr).trim() || String(stdout).trim()).split("\n");
      const said = printed.findLast((line) => line.includes("Error:")) ?? printed.at(-1);
      let why = said.replace(/^\W+/, "") || `netlify ended with ${error.code ?? error.signal}`;
      if (error.killed) why = `netlify did not answer in ${CLI_TIMEOUT_MS / 1000} s`;
      if (error.code === "ENOENT") why = "the netlify command was not found";
      reject(Object.assign(new Error(why), { code: error.code }));
    });
    // Nothing is typed into it: a question gets no answer instead of a wait.
    child.stdin?.end();
  });
}

/** The site's store, through the netlify command. */
function cliStore(siteID, env) {
  /** The stored text; null if there is none. */
  async function get(key) {
    try {
      const printed = await netlify(["blobs:get", STORE, key], siteID, env);
      // The value is the last thing printed, whatever was said before it.
      return printed.trimEnd().split("\n").at(-1);
    } catch (error) {
      if (error.message.includes(`Blob ${key} does not exist in store ${STORE}`)) return null;
      throw error;
    }
  }

  async function set(key, value) {
    let failed = null;
    try {
      // Without --force it asks before writing over a value.
      await netlify(["blobs:set", STORE, key, value, "--force"], siteID, env);
    } catch (error) {
      if (error.code === "ENOENT") throw error;
      failed = error;
    }
    let stored;
    try {
      stored = await get(key);
    } catch {
      // The command's own word stands when the value cannot be read back.
      if (!failed) return;
      throw Object.assign(failed, { unsure: true });
    }
    if (stored === value) return;
    throw failed ?? new Error(`netlify ended without an error, but the store reads ${JSON.stringify(stored)}`);
  }

  const remove = (key) => netlify(["blobs:delete", STORE, key, "--force"], siteID, env);

  return { get, set, delete: remove };
}

/**
 * Returns the exit code: 0 confirmed, 1 not confirmed, 2 not attempted.
 *
 * @param {string[]} argv
 * @param {{
 *   env?: Record<string, string | undefined>,
 *   fetch?: typeof globalThis.fetch,
 *   sleep?: (ms: number) => Promise<unknown>,
 *   log?: (line: string) => void,
 *   trial?: boolean,
 * }} [deps]
 * @returns {Promise<number>}
 */
export async function run(
  argv,
  { env = process.env, fetch = globalThis.fetch, sleep = pause, log = console.log, trial = thisCheckoutIsATrial() } = {},
) {
  const [action] = argv;
  if (action !== "off" && action !== "on") {
    log("usage: node scripts/comment-feed.mjs off|on");
    return 2;
  }
  const { NETLIFY_AUTH_TOKEN: token, NETLIFY_SITE_ID: siteID } = env;
  if (!siteID) {
    log("NOTHING CHANGED: set NETLIFY_SITE_ID first.");
    return 2;
  }
  const deployID = env.COMMENT_FEED_DEPLOY_ID;
  if (trial) {
    if (!token) {
      log(
        "NOTHING CHANGED: TRIAL is true in this checkout, and the netlify command cannot open a deploy's store. " +
          "To switch the trial draft, set NETLIFY_AUTH_TOKEN. To switch the live list, run this from a checkout " +
          "where TRIAL is false.",
      );
      return 2;
    }
    if (!deployID || !env.COMMENT_FEED_URL) {
      log(
        "NOTHING CHANGED: TRIAL is true in this checkout. To switch the trial draft, set COMMENT_FEED_DEPLOY_ID and " +
          "COMMENT_FEED_URL to its own. To switch the live list, run this from a checkout where TRIAL is false.",
      );
      return 2;
    }
    log(`TRIAL: writing the store of deploy ${deployID} only. The live list is not touched.`);
  } else if (action === "on" && deployID) {
    // Taking the live list down by mistake is cheap; bringing it back is not.
    log(
      "NOTHING CHANGED: COMMENT_FEED_DEPLOY_ID names a draft, but this checkout switches the live list. " +
        "Unset it to bring the live list back.",
    );
    return 2;
  }
  const open = (fetcher) =>
    trial
      ? getDeployStore({ name: STORE, deployID, siteID, token, fetch: fetcher })
      : getStore({ name: STORE, siteID, token, fetch: fetcher });
  const url = env.COMMENT_FEED_URL || LIVE_URL;
  const started = Date.now();
  const elapsed = () => ((Date.now() - started) / 1000).toFixed(1);

  /** One store call. Giving up on it also refuses the client's later tries. */
  async function inStore(work) {
    const abort = new AbortController();
    let timer;
    const givenUp = new Promise((_, reject) => {
      timer = setTimeout(() => {
        abort.abort();
        reject(new Error(TIMED_OUT));
      }, STORE_TIMEOUT_MS);
    });
    const cancellable = async (input, init) => {
      abort.signal.throwIfAborted();
      return fetch(input, { ...init, signal: abort.signal });
    };
    try {
      return await Promise.race([work(open(cancellable)), givenUp]);
    } finally {
      clearTimeout(timer);
    }
  }

  const store = token
    ? {
        get: (key) => inStore((blobs) => blobs.get(key, { type: "text" })),
        set: (key, value) => inStore((blobs) => blobs.set(key, value)),
        delete: (key) => inStore((blobs) => blobs.delete(key)),
      }
    : cliStore(siteID, env);
  if (!token) log("No NETLIFY_AUTH_TOKEN: using the netlify command and its login.");

  try {
    if (action === "on") {
      const was = await store.get(KEY);
      // Nothing stored from before it went off is brought back.
      if (was !== null && was !== "on") await store.delete(LIST_KEY);
    }
    await store.set(KEY, action);
  } catch (error) {
    if (error.message === TIMED_OUT) {
      log(`NOT CONFIRMED: ${TIMED_OUT}, so the switch may or may not be written. Run this again.`);
    } else if (error.unsure) {
      log(`NOT CONFIRMED: the switch may or may not be written (${error.message}). Run this again.`);
    } else {
      log(`NOTHING CHANGED: the switch could not be written (${error.message}).`);
    }
    if (!token) log(await standing());
    return 1;
  }
  log(`switch set to ${action}`);

  let listLeft = false;
  if (action === "off") {
    try {
      await store.delete(LIST_KEY);
    } catch (error) {
      listLeft = true;
      log(`the stored list could not be removed (${error.message}). It is not served while off, and "on" removes it.`);
    }
  } else {
    try {
      await store.delete(HOLD_KEY);
    } catch (error) {
      log(`the hold could not be lifted (${error.message}): the list may take some hours to come back.`);
    }
  }

  async function purge() {
    try {
      if (!token) {
        const payload = JSON.stringify({ body: { site_id: siteID, cache_tags: [TAG] } });
        await netlify(["api", "purgeCache", "--data", payload], siteID, env);
        return true;
      }
      const response = await fetch(PURGE_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ site_id: siteID, cache_tags: [TAG] }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) log(`purge refused: HTTP ${response.status}`);
      return response.ok;
    } catch (error) {
      log(`purge failed: ${error.message}`);
      return false;
    }
  }

  /** "off", "list", or a description of anything else. */
  async function read() {
    try {
      // A cold refresh can take most of a minute.
      const response = await fetch(url, { signal: AbortSignal.timeout(65_000) });
      const body = await response.json();
      if (response.status === 503 && body.reason === "off") return "off";
      if (response.status === 200 && Array.isArray(body.rows)) return "list";
      return `${response.status} ${body.reason ?? ""}`.trim();
    } catch (error) {
      return `no answer (${error.message})`;
    }
  }

  /** What a visitor gets now, for a switch that did not go through. */
  async function standing() {
    const seen = await read();
    if (seen === "off") return `One look at ${url} found the list off, but other copies may still be served. Run this again.`;
    if (seen === "list") return `The list is PUBLIC: ${url} is serving it.`;
    return `Whether the list is public could not be told: ${url} answered ${seen}.`;
  }

  const wanted = action === "off" ? "off" : "list";
  let purged = await purge();
  let agreedAt = null;
  let seen;
  do {
    seen = await read();
    if (seen !== wanted) agreedAt = null;
    else if (action === "on") {
      log(`on after ${elapsed()} s: ${url} is serving the list.`);
      return 0;
    } else if (purged) {
      // Off has to be seen twice with a purge between, so that a reply already
      // on its way when the first purge ran is dropped too.
      if (agreedAt !== null) {
        log(`off after ${agreedAt} s: ${url} answers off.`);
        if (token || !listLeft) return 0;
        log('HALF DONE: the list is down, but its stored copy is still in the store. Run "off" again.');
        return 1;
      }
      agreedAt = elapsed();
    }
    await sleep(ROUND_MS);
    purged = await purge();
  } while (Date.now() - started < GIVE_UP_MS);

  log(`NOT CONFIRMED after ${elapsed()} s. The switch is written "${action}", last answer from ${url}: ${seen}.`);
  log(
    action === "off"
      ? `A cached list may still be served. Purge the cache tag "${TAG}" or trigger any deploy.`
      : "The switch is on, but the list is not being served yet.",
  );
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await run(process.argv.slice(2));
}
