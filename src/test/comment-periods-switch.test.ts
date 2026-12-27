// @vitest-environment node
import { getStore } from "@netlify/blobs";
import type { Context } from "@netlify/functions";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import handler, { commentPeriodsFor } from "../../netlify/functions/comment-periods.mts";
import { isTrial, run } from "../../scripts/comment-feed.mjs";
import { FakePortal, fakePlans } from "./fixtures/comment-periods";
import { fakeBlobs as blobs } from "./mocks/netlify-blobs";

// The script's only way to start a program. Mocked for the whole file, so that no
// test can run the real netlify command.
const child = vi.hoisted(() => ({ execFile: vi.fn() }));
vi.mock("node:child_process", () => child);

const LIVE = "https://opencanopy.ca/api/comment-periods";
const PURGE = "https://api.netlify.com/api/v1/purge";
const ENV = { NETLIFY_AUTH_TOKEN: "test-token", NETLIFY_SITE_ID: "test-site" };
const NOW = new Date("2027-01-10T18:00:00Z");
const SWITCH = "comment-feed/switch";
const HOLD = "comment-feed/hold";
const LIST = "comment-feed/list";

let portal: FakePortal;
/** The CDN's copy of the reply, which only a purge (or its age) removes. */
let edge: { body: string; status: number; headers: Headers } | null;
let purges: { authorization: string | null; body: unknown; switchThen: string | undefined }[];
let purgeStatus: number;
let lines: string[];
/** Run at each purge that works: what the CDN does with it. */
let purgeEdge: () => void;

/** One fetch for the script and the function: the store, the Netlify API, the live address and the portal. */
async function network(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = String(input);
  if (blobs.handles(url)) return blobs.fetch(input, init);
  if (url === PURGE) {
    purges.push({
      authorization: new Headers(init?.headers).get("authorization"),
      body: JSON.parse(String(init?.body)),
      switchThen: blobs.value(SWITCH),
    });
    if (purgeStatus < 300) purgeEdge();
    return new Response("", { status: purgeStatus });
  }
  if (url === LIVE) {
    if (edge) return new Response(edge.body, edge);
    const res = await handler(new Request(url), { deploy: { id: "deploy-a", published: true } } as unknown as Context);
    if (/max-age=[1-9]/.test(res.headers.get("netlify-cdn-cache-control") ?? "")) {
      edge = { body: await res.clone().text(), status: res.status, headers: res.headers };
    }
    return res;
  }
  return portal.fetch(input, init);
}

// ── The netlify command ─────────────────────────────────────

interface Run {
  file: string;
  args: string[];
  options: { cwd: string; env: Record<string, string>; timeout: number; killSignal: string; shell?: unknown };
  stdinClosed: boolean;
}

/**
 * "fails": nothing done, an error. "lost": done, then an error. "hangs": killed at
 * the time limit. "silent": ends with exit code 0 having done nothing, as it does
 * when a question it asks gets no yes.
 */
type CliFault = "fails" | "lost" | "hangs" | "silent" | undefined;

type Ended = (error: (Error & { code?: number | string | null; killed?: boolean }) | null, out: string, err: string) => void;

/**
 * netlify-cli 26.1.0 as its source behaves: the site from the environment, the
 * site's store only, values printed on a line, errors on stderr with exit code 1.
 */
class FakeNetlify {
  runs: Run[] = [];
  purges: { body: unknown; switchThen: string | undefined }[] = [];
  fault: (args: string[]) => CliFault = () => undefined;
  installed = true;
  loggedIn = true;
  /** Printed before whatever a command has to say. */
  noise = "";

  reset(): void {
    this.runs = [];
    this.purges = [];
    this.fault = () => undefined;
    this.installed = this.loggedIn = true;
    this.noise = "";
  }

  /** The commands run, each as one line. */
  commands(): string[] {
    return this.runs.map((run) => run.args.join(" "));
  }

  execFile = (file: string, args: string[], options: Run["options"], ended: Ended) => {
    const run: Run = { file, args, options, stdinClosed: false };
    this.runs.push(run);
    void this.answer(args, options.env).then(
      (out) => ended(null, this.noise + out, ""),
      (failure: { code?: number | string | null; killed?: boolean; message: string }) =>
        ended(
          Object.assign(new Error("Command failed"), {
            code: failure.code === undefined ? 1 : failure.code,
            killed: failure.killed ?? false,
          }),
          this.noise,
          failure.message && ` \u203a   Error: ${failure.message}\n`,
        ),
    );
    return { stdin: { end: () => void (run.stdinClosed = true) } };
  };

  private async answer(args: string[], env: Record<string, string>): Promise<string> {
    if (!this.installed) throw { code: "ENOENT", message: "" };
    const fault = this.fault(args);
    if (fault === "hangs") throw { code: null, killed: true, message: "" };
    if (fault === "fails") throw new Error("Could not reach Netlify");
    if (fault === "silent") return "";
    const out = await this.command(args, env);
    if (fault === "lost") throw new Error("the reply was lost");
    return out;
  }

  private async command(args: string[], env: Record<string, string>): Promise<string> {
    const [command, ...rest] = args;
    if (command === "api") {
      const [method, flag, data] = rest;
      const { body } = JSON.parse(data) as { body?: unknown };
      if (method !== "purgeCache" || flag !== "--data" || !body) throw new Error("Bad Request");
      if (!this.loggedIn || purgeStatus >= 300) throw new Error("Unauthorized");
      this.purges.push({ body, switchThen: blobs.value(SWITCH) });
      purgeEdge();
      return '""';
    }
    const siteID = env.NETLIFY_SITE_ID;
    if (!siteID) throw new Error("You don't appear to be in a folder that is linked to a project");
    if (!this.loggedIn) throw new Error(`Not authorized to view the currently linked project (${siteID})`);
    const force = rest.includes("--force");
    const [name, key, ...value] = rest.filter((part) => part !== "--force");
    const store = getStore({ name, siteID, token: "login-token", fetch: network });
    if (command === "blobs:get") {
      const stored = await store.get(key, { type: "text" });
      // The name comes out coloured, as the command prints it to a terminal.
      if (stored === null) throw new Error(`Blob \u001b[33m${key}\u001b[39m does not exist in store ${name}`);
      return `${stored}\n`;
    }
    if (command === "blobs:set") {
      if (!force && (await store.get(key, { type: "text" }))) return "Warning: the blob will be overwritten.\n";
      await store.set(key, value.join(" "));
      return `Success: Blob ${key} set in store ${name}\n`;
    }
    if (command === "blobs:delete") {
      if (!force) return "Warning: the blob will be deleted.\n";
      await store.delete(key);
      return `Success: Blob ${key} deleted from store ${name}\n`;
    }
    throw new Error(`unknown command ${command}`);
  }
}

const cli = new FakeNetlify();

const feed = (action: string, env: Record<string, string> = ENV) =>
  run([action], {
    env,
    fetch: network,
    sleep: async (ms: number) => void vi.setSystemTime(Date.now() + ms),
    log: (line: string) => void lines.push(line),
  });

const visitor = async () => {
  const res = await network(LIVE);
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  blobs.reset();
  vi.stubEnv("NETLIFY_BLOBS_CONTEXT", blobs.context());
  purgeEdge = () => void (edge = null);
  portal = new FakePortal(fakePlans(3));
  edge = null;
  purges = [];
  purgeStatus = 202;
  lines = [];
  vi.stubGlobal("fetch", network);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  cli.reset();
  child.execFile.mockReset();
  child.execFile.mockImplementation(cli.execFile);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  expect(portal.strays()).toEqual([]);
});

describe("comment-feed off", () => {
  it("writes the switch, then purges the tag, and reads the live address until it is off", async () => {
    expect((await visitor()).status).toBe(200);
    expect(edge).not.toBeNull();

    expect(await feed("off")).toBe(0);

    expect(await visitor()).toEqual({ status: 503, body: { reason: "off" } });
    expect(blobs.value(SWITCH)).toBe("off");
    expect(purges[0]).toEqual({
      authorization: "Bearer test-token",
      body: { site_id: "test-site", cache_tags: ["comment-periods"] },
      switchThen: "off",
    });
    const written = blobs.asked(SWITCH, "PUT");
    expect(written).toHaveLength(1);
    expect(written[0].via).toBe("api");
    expect(lines.join("\n")).toMatch(/off after [\d.]+ s/);
  });

  it("leaves no stored list behind", async () => {
    await visitor();
    expect(blobs.value(LIST)).toBeDefined();
    await feed("off");
    expect(blobs.value(LIST)).toBeUndefined();
  });

  it("says so when the stored list cannot be removed", async () => {
    blobs.fault = (request) => (request.method === "DELETE" ? "error" : undefined);
    expect(await feed("off")).toBe(0);
    expect(lines.join("\n")).toMatch(/stored list could not be removed/);
  });

  it("purges a second time, for a reply that was already on its way", async () => {
    await feed("off");
    expect(purges.length).toBeGreaterThanOrEqual(2);
  });

  it("purges again while the old list is still being served", async () => {
    await visitor();
    const kept = edge;
    let stale = 3;
    // The first purges do not take: the old copy stays.
    purgeEdge = () => void (edge = stale-- > 0 ? kept : null);
    expect(await feed("off")).toBe(0);
    expect(purges.length).toBeGreaterThanOrEqual(4);
    expect((await visitor()).status).toBe(503);
  });

  it("fails loudly when the purge is refused, even if one read says off", async () => {
    purgeStatus = 401;
    expect(await feed("off")).toBe(1);
    expect(blobs.value(SWITCH)).toBe("off");
    expect(lines.join("\n")).toMatch(/NOT CONFIRMED/);
    expect(lines.join("\n")).toMatch(/401/);
  });

  it("fails loudly when the live address keeps serving the list", async () => {
    await visitor();
    const kept = edge;
    purgeEdge = () => void (edge = kept);
    expect(await feed("off")).toBe(1);
    expect(lines.join("\n")).toMatch(/NOT CONFIRMED/);
    expect(Date.now() - NOW.getTime()).toBeGreaterThanOrEqual(120_000);
  });

  it("does not call it confirmed when the function cannot read the switch", async () => {
    blobs.readsFail = true;
    expect(await feed("off")).toBe(1);
    expect(lines.join("\n")).toMatch(/NOT CONFIRMED/);
    expect(lines.join("\n")).toMatch(/503 switch-unreadable/);
  });

  it("changes nothing without the site's id", async () => {
    expect(await feed("off", { NETLIFY_AUTH_TOKEN: "test-token" })).toBe(2);
    expect(await feed("off", {})).toBe(2);
    expect(blobs.entries.size).toBe(0);
    expect(purges).toHaveLength(0);
    expect(cli.runs).toEqual([]);
  });

  it("runs no netlify command when a token is set", async () => {
    await feed("off");
    await feed("on");
    expect(cli.runs).toEqual([]);
  });

  it("says nothing changed when the switch cannot be written", async () => {
    blobs.writesFail = true;
    expect(await feed("off")).toBe(1);
    expect(purges).toHaveLength(0);
    expect(lines.join("\n")).toMatch(/NOTHING CHANGED/);
  });

  it("gives up on a store that does not answer, and tries it no more", async () => {
    vi.useFakeTimers();
    blobs.fault = () => "hang";
    let code: number | undefined;
    const pending = feed("off").then((value) => (code = value));
    await vi.advanceTimersByTimeAsync(12_001);
    expect(code).toBe(1);
    await pending;
    expect(lines.join("\n")).toMatch(/may or may not be written/);
    expect(purges).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(blobs.asked(SWITCH)).toHaveLength(1);
  });

  it.each(["", "stop", "OFF"])("refuses the action %j", async (action) => {
    expect(await feed(action)).toBe(2);
    expect(blobs.entries.size).toBe(0);
  });
});

describe("comment-feed on", () => {
  it("brings the list back, with nothing stored from before it went off", async () => {
    await visitor();
    await feed("off");
    portal.down = true;
    expect(await feed("on")).toBe(1);
    expect(lines.join("\n")).toMatch(/unavailable/);
    expect((await visitor()).status).toBe(503);

    portal.down = false;
    vi.setSystemTime(Date.now() + 61_000);
    expect(await feed("on")).toBe(0);
    expect((await visitor()).body.total).toBe(3);
    expect(lines.join("\n")).toMatch(/on after [\d.]+ s/);
  });

  it("removes a list left in the store while the switch was off", async () => {
    await visitor();
    const old = blobs.value(LIST)!;
    await feed("off");
    blobs.put(LIST, old);
    portal.down = true;
    expect(await feed("on")).toBe(1);
    expect((await visitor()).status).toBe(503);
  });

  it("keeps the stored list when the switch was on already", async () => {
    await visitor();
    edge = null;
    portal.down = true;
    expect(await feed("on")).toBe(0);
    expect((await visitor()).body.total).toBe(3);
  });

  it("changes nothing when a list from before cannot be removed", async () => {
    await visitor();
    await feed("off");
    blobs.fault = (request) => (request.method === "DELETE" ? "error" : undefined);
    expect(await feed("on")).toBe(1);
    expect(blobs.value(SWITCH)).toBe("off");
    expect(lines.join("\n")).toMatch(/NOTHING CHANGED/);
  });

  it("lifts the one hold, so a list just fetched can be fetched again at once", async () => {
    await visitor();
    await feed("off");
    expect(blobs.value(HOLD)).toBeDefined();
    expect(await feed("on")).toBe(0);
    expect(portal.count("summary")).toBe(2);
    expect(blobs.asked(HOLD, "DELETE")).toHaveLength(1);
  });

  it("costs the Province one attempt, not one for every round it waits", async () => {
    await feed("off");
    portal.down = true;
    expect(await feed("on")).toBe(1);
    expect(portal.count()).toBe(2);
  });

  it("says so when the hold cannot be lifted", async () => {
    blobs.holdsFail = true;
    expect(await feed("on")).toBe(1);
    expect(lines.join("\n")).toMatch(/hold could not be lifted/);
  });
});

describe("comment-feed in a checkout set for a trial", () => {
  const DRAFT = "https://draft1--site.netlify.app/api/comment-periods";
  const OWN = "deploy:draft1:comment-feed";
  const TRIAL_ENV = { ...ENV, COMMENT_FEED_DEPLOY_ID: "draft1", COMMENT_FEED_URL: DRAFT };
  const trialFunction = commentPeriodsFor(true);

  /** The draft's address is served by the trial build; everything else as before. */
  const draftNetwork = (input: string | URL | Request, init?: RequestInit) =>
    String(input) === DRAFT
      ? trialFunction(new Request(DRAFT), { deploy: { id: "draft1", published: false } } as unknown as Context)
      : network(input, init);

  const trialFeed = (action: string, env: Record<string, string> = TRIAL_ENV) =>
    run([action], {
      env,
      trial: true,
      fetch: draftNetwork,
      sleep: async (ms: number) => void vi.setSystemTime(Date.now() + ms),
      log: (line: string) => void lines.push(line),
    });

  const siteRequests = () => blobs.requests.filter((request) => request.key.startsWith("comment-feed/"));

  it("is told by the function's own line, and by nothing looser", () => {
    const source = readFileSync("netlify/functions/comment-periods.mts", "utf8");
    expect(isTrial(source)).toBe(false);
    expect(isTrial(source.replace("export const TRIAL = false;", "export const TRIAL = true;"))).toBe(true);
    expect(isTrial("")).toBe(true);
  });

  it.each<[string, Record<string, string>]>([
    ["nothing to say which draft", ENV],
    ["no address", { ...ENV, COMMENT_FEED_DEPLOY_ID: "draft1" }],
    ["no deploy", { ...ENV, COMMENT_FEED_URL: DRAFT }],
  ])("changes nothing with %s", async (_, env) => {
    for (const action of ["off", "on"]) expect(await trialFeed(action, env)).toBe(2);
    expect(blobs.requests).toEqual([]);
    expect(purges).toHaveLength(0);
    expect(lines.join("\n")).toMatch(/NOTHING CHANGED: TRIAL is true/);
  });

  it("takes the draft down and brings it back without opening the site's store", async () => {
    blobs.put(LIST, "the live list");
    blobs.put(HOLD, "the live hold");

    expect(await trialFeed("off")).toBe(0);
    expect(blobs.value(`${OWN}/switch`)).toBe("off");
    expect(await trialFeed("on")).toBe(0);
    expect(blobs.value(`${OWN}/switch`)).toBe("on");

    expect(siteRequests()).toEqual([]);
    expect([blobs.value(SWITCH), blobs.value(LIST), blobs.value(HOLD)]).toEqual([undefined, "the live list", "the live hold"]);
    expect(lines.join("\n")).toMatch(/TRIAL: writing the store of deploy draft1 only/);
  });

  it("pays no heed to a deploy id outside a trial", async () => {
    await visitor();
    expect(await feed("off", { ...ENV, COMMENT_FEED_DEPLOY_ID: "draft1" })).toBe(0);
    expect(blobs.value(SWITCH)).toBe("off");
    expect(blobs.value(`${OWN}/switch`)).toBeUndefined();
  });

  it("does not bring the live list back on a draft's settings", async () => {
    await visitor();
    await feed("off");
    expect(await feed("on", { ...ENV, COMMENT_FEED_DEPLOY_ID: "draft1", COMMENT_FEED_URL: DRAFT })).toBe(2);
    expect(blobs.value(SWITCH)).toBe("off");
    expect(lines.join("\n")).toMatch(/NOTHING CHANGED: COMMENT_FEED_DEPLOY_ID names a draft/);
  });
});

describe("comment-feed without a token, through the netlify command", () => {
  const NO_TOKEN = { NETLIFY_SITE_ID: "test-site" };
  const PURGE_COMMAND = 'api purgeCache --data {"body":{"site_id":"test-site","cache_tags":["comment-periods"]}}';
  const byCli = (action: string, env: Record<string, string> = NO_TOKEN) => feed(action, env);
  const said = () => lines.join("\n");
  const is = (command: string, key: string) => (args: string[]) => args[0] === command && args[2] === key;
  const failing = (command: string, key: string) => (args: string[]) => (is(command, key)(args) ? "fails" : undefined);

  it("takes the list down with these commands, and the function reads what they wrote", async () => {
    expect((await visitor()).status).toBe(200);

    expect(await byCli("off")).toBe(0);

    expect(cli.commands()).toEqual([
      "blobs:set comment-feed switch off --force",
      "blobs:get comment-feed switch",
      "blobs:delete comment-feed list --force",
      PURGE_COMMAND,
      PURGE_COMMAND,
    ]);
    expect(blobs.value(SWITCH)).toBe("off");
    expect(blobs.value(LIST)).toBeUndefined();
    expect(cli.purges[0].switchThen).toBe("off");
    expect(await visitor()).toEqual({ status: 503, body: { reason: "off" } });
    expect(said()).toMatch(/using the netlify command/);
    expect(said()).toMatch(/off after [\d.]+ s/);
    // The script's own purge address is for the token.
    expect(purges).toHaveLength(0);
  });

  it("brings the list back with these commands", async () => {
    await visitor();
    await byCli("off");
    cli.runs = [];

    expect(await byCli("on")).toBe(0);

    expect(cli.commands()).toEqual([
      "blobs:get comment-feed switch",
      "blobs:delete comment-feed list --force",
      "blobs:set comment-feed switch on --force",
      "blobs:get comment-feed switch",
      "blobs:delete comment-feed hold --force",
      PURGE_COMMAND,
    ]);
    expect((await visitor()).body.total).toBe(3);
  });

  it("takes a switch that was never set as on, and keeps the stored list", async () => {
    await visitor();
    expect(await byCli("on")).toBe(0);
    expect(cli.commands()).not.toContain("blobs:delete comment-feed list --force");
    expect(blobs.value(LIST)).toBeDefined();
  });

  it.each<[string, Record<string, string>]>([
    ["no token", NO_TOKEN],
    ["an empty one", { ...NO_TOKEN, NETLIFY_AUTH_TOKEN: "" }],
  ])("runs it with no shell, the site named and nothing to type into, given %s", async (_, env) => {
    expect(await byCli("off", { ...env, PATH: "/somewhere/bin" })).toBe(0);
    expect(cli.runs.length).toBeGreaterThan(0);
    for (const run of cli.runs) {
      expect(run.file).toBe("netlify");
      expect(run.options.shell).toBeUndefined();
      expect(run.options.env).toEqual({ PATH: "/somewhere/bin", NETLIFY_SITE_ID: "test-site", FORCE_COLOR: "0" });
      expect(run.options).toMatchObject({ timeout: 30_000, killSignal: "SIGKILL" });
      expect(existsSync(`${run.options.cwd}/netlify.toml`)).toBe(true);
      expect(run.stdinClosed).toBe(true);
    }
  });

  it("finds the value under anything else the command prints", async () => {
    cli.noise = "Warning: something about this computer\n";
    expect(await byCli("off")).toBe(0);
    expect(blobs.value(SWITCH)).toBe("off");
  });

  it("does not believe a command that ended well and wrote nothing", async () => {
    await visitor();
    blobs.put(SWITCH, "on");
    cli.fault = (args) => (args[0] === "blobs:set" ? "silent" : undefined);
    expect(await byCli("off")).toBe(1);
    expect(said()).toMatch(/NOTHING CHANGED: .*the store reads "on"/);
    expect(said()).toMatch(/The list is PUBLIC: https:\/\/opencanopy\.ca\/api\/comment-periods is serving it/);
    expect(cli.purges).toEqual([]);
  });

  it("says nothing changed when the write fails and the store shows it", async () => {
    await visitor();
    blobs.put(SWITCH, "on");
    cli.fault = failing("blobs:set", "switch");
    expect(await byCli("off")).toBe(1);
    expect(said()).toMatch(/NOTHING CHANGED: .*\(Error: Could not reach Netlify\)/);
    expect(said()).toMatch(/The list is PUBLIC/);
    expect(cli.purges).toEqual([]);
  });

  it("goes on when a write that reported failure can be read back", async () => {
    cli.fault = (args) => (args[0] === "blobs:set" ? "lost" : undefined);
    expect(await byCli("off")).toBe(0);
    expect(cli.purges.length).toBeGreaterThanOrEqual(2);
  });

  it("goes on when the write reported success and cannot be read back", async () => {
    cli.fault = failing("blobs:get", "switch");
    expect(await byCli("off")).toBe(0);
    expect(blobs.value(SWITCH)).toBe("off");
    expect(cli.purges.length).toBeGreaterThanOrEqual(2);
  });

  it("says why when it is not logged in, and what the list is doing", async () => {
    await visitor();
    cli.loggedIn = false;
    expect(await byCli("off")).toBe(1);
    expect(said()).toMatch(/may or may not be written \(Error: Not authorized to view/);
    expect(said()).toMatch(/The list is PUBLIC/);
    expect(blobs.value(SWITCH)).toBeUndefined();
  });

  it("says the command is missing, and runs nothing more", async () => {
    cli.installed = false;
    expect(await byCli("off")).toBe(1);
    expect(said()).toMatch(/NOTHING CHANGED: .*the netlify command was not found/);
    expect(cli.runs).toHaveLength(1);
  });

  it("says the switch may or may not be written when the command stops answering", async () => {
    cli.fault = () => "hangs";
    expect(await byCli("off")).toBe(1);
    expect(said()).toMatch(/NOT CONFIRMED: the switch may or may not be written \(netlify did not answer in 30 s\)/);
    expect(cli.purges).toEqual([]);
  });

  it("says so when the live address cannot say either", async () => {
    cli.fault = () => "fails";
    blobs.readsFail = true;
    expect(await byCli("off")).toBe(1);
    expect(said()).toMatch(/Whether the list is public could not be told: .* answered 503 switch-unreadable/);
  });

  it("changes nothing on the way on when the switch cannot be read", async () => {
    await visitor();
    await byCli("off");
    cli.runs = [];
    cli.fault = () => "fails";
    expect(await byCli("on")).toBe(1);
    expect(cli.commands()).toEqual(["blobs:get comment-feed switch"]);
    expect(said()).toMatch(/NOTHING CHANGED/);
    expect(said()).toMatch(/One look at .* found the list off, but other copies may still be served/);
  });

  it("stays off when a list from before cannot be removed", async () => {
    await visitor();
    await byCli("off");
    cli.fault = failing("blobs:delete", "list");
    expect(await byCli("on")).toBe(1);
    expect(blobs.value(SWITCH)).toBe("off");
    expect(said()).toMatch(/NOTHING CHANGED/);
    expect(said()).toMatch(/One look at .* found the list off/);
  });

  it("calls off half done, and fails, when the stored list is left behind", async () => {
    await visitor();
    cli.fault = failing("blobs:delete", "list");
    expect(await byCli("off")).toBe(1);
    expect(said()).toMatch(/stored list could not be removed/);
    expect(said()).toMatch(/HALF DONE: the list is down/);
    expect((await visitor()).status).toBe(503);
  });

  it("fails loudly when the purge is refused", async () => {
    purgeStatus = 401;
    expect(await byCli("off")).toBe(1);
    expect(said()).toMatch(/purge failed: Error: Unauthorized/);
    expect(said()).toMatch(/NOT CONFIRMED.*written "off"/);
    expect(said()).toMatch(/A cached list may still be served/);
  });

  it("changes nothing in a trial checkout, which it cannot reach", async () => {
    const env = { ...NO_TOKEN, COMMENT_FEED_DEPLOY_ID: "draft1", COMMENT_FEED_URL: "https://draft1.example/api" };
    const log = (line: string) => void lines.push(line);
    for (const action of ["off", "on"]) expect(await run([action], { env, trial: true, fetch: network, log })).toBe(2);
    expect(cli.runs).toEqual([]);
    expect(blobs.requests).toEqual([]);
    expect(said()).toMatch(/NOTHING CHANGED: TRIAL is true.*cannot open a deploy's store/);
  });
});
