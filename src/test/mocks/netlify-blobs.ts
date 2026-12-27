/**
 * A stand-in for the Netlify Blobs service, at the level of HTTP, so that tests
 * run the real client: its retries, its reading of status codes and its
 * conditional writes. A conditional write is checked and made in one step:
 * `if-none-match` refuses a key that exists, `if-match` one that has changed.
 *
 * Under NODE_ENV=test the client waits 1 ms between tries. In a deployed
 * function it waits 5 s; comment-periods-store.test.ts runs it that way.
 */
const EDGE = "https://blobs-edge.test";
const UNCACHED_EDGE = "https://blobs-uncached.test";
const SIGNED = "https://blobs-signed.test";
const API = "https://api.netlify.com/api/v1/blobs";

interface Entry {
  data: string;
  etag: string;
}

export interface BlobsRequest {
  method: string;
  /** Store and key, as in "comment-feed/switch", or "deploy:{id}:comment-feed/switch". */
  key: string;
  headers: Headers;
  body?: string;
  /** Which way in: the function's two edge addresses, or the API the script uses. */
  via: "strong" | "eventual" | "api";
  at: number;
}

/**
 * "error": a 503, nothing done. "hang": no answer until the caller gives up.
 * "lost": done, but answered with a 503. "refused": a 412, nothing done.
 */
export type Fault = "error" | "hang" | "lost" | "refused" | undefined;

export class FakeBlobs {
  entries = new Map<string, Entry>();
  requests: BlobsRequest[] = [];
  fault: (request: BlobsRequest) => Fault = () => undefined;
  readsFail = false;
  readsHang = false;
  writesFail = false;
  /** Fails everything to do with the hold, leaving the switch readable. */
  holdsFail = false;
  /** Fails the write that resets the hold: it can be taken but never reset. */
  holdResetsFail = false;
  private version = 0;

  reset(): void {
    this.entries.clear();
    this.requests = [];
    this.fault = () => undefined;
    this.readsFail = this.readsHang = this.writesFail = this.holdsFail = this.holdResetsFail = false;
  }

  /** What Netlify hands a function so that the client can find the service. */
  context(): string {
    const context = {
      edgeURL: EDGE,
      uncachedEdgeURL: UNCACHED_EDGE,
      siteID: "test-site",
      token: "function-token",
      primaryRegion: "us-east-2",
    };
    return Buffer.from(JSON.stringify(context)).toString("base64");
  }

  put(key: string, data: string): void {
    this.entries.set(key, { data, etag: `"${++this.version}"` });
  }

  value(key: string): string | undefined {
    return this.entries.get(key)?.data;
  }

  json(key: string) {
    const data = this.value(key);
    return data === undefined ? undefined : JSON.parse(data);
  }

  /** The requests made for one key, by method if one is given. */
  asked(key: string, method?: string): BlobsRequest[] {
    return this.requests.filter((request) => request.key === key && (!method || request.method === method));
  }

  handles(input: string | URL | Request): boolean {
    const url = String(input instanceof Request ? input.url : input);
    return [EDGE, UNCACHED_EDGE, SIGNED, API].some((base) => url.startsWith(`${base}/`));
  }

  private configured(request: BlobsRequest): Fault {
    const read = request.method === "GET";
    const hold = request.key.endsWith("/hold");
    if (read && this.readsHang) return "hang";
    if (read ? this.readsFail : this.writesFail) return "error";
    if (hold && this.holdsFail) return "error";
    // A claim names who is taking the hold; a reset does not.
    if (hold && this.holdResetsFail && request.method === "PUT" && !JSON.parse(request.body!).by) return "error";
    return this.fault(request);
  }

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const headers = new Headers(init?.headers);
    const method = (init?.method ?? "GET").toUpperCase();
    const isApi = url.href.startsWith(`${API}/`);
    // A deploy's own store is addressed by region: /region:{name}/{site}/deploy:{id}:{store}/{key}.
    const path = isApi ? url.pathname.slice(new URL(API).pathname.length) : url.pathname;
    const [, , store, ...rest] = path.replace(/^\/region:[^/]+/, "").split("/");
    const key = `${store.replace(/^site:/, "")}/${rest.join("/")}`;

    // A real call takes time, so requests made together overlap.
    await Promise.resolve();
    init?.signal?.throwIfAborted();

    // Through the API, a read or write first asks for an address to use.
    if (isApi && headers.get("accept")?.includes("signed-url")) return Response.json({ url: `${SIGNED}${path}` });

    const via = url.origin === UNCACHED_EDGE ? "strong" : url.origin === EDGE ? "eventual" : "api";
    const body = typeof init?.body === "string" ? init.body : undefined;
    const request: BlobsRequest = { method, key, headers, body, via, at: Date.now() };
    this.requests.push(request);

    const fault = this.configured(request);
    if (fault === "error") return new Response("", { status: 503 });
    if (fault === "refused") return new Response("", { status: 412 });
    if (fault === "hang") {
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    }
    const response = this.answer(request);
    return fault === "lost" ? new Response("", { status: 503 }) : response;
  };

  private answer({ method, key, headers, body }: BlobsRequest): Response {
    const current = this.entries.get(key);
    if (method === "GET") {
      return current ? new Response(current.data, { headers: { etag: current.etag } }) : new Response("", { status: 404 });
    }
    if (method === "DELETE") {
      this.entries.delete(key);
      return new Response(null, { status: 204 });
    }
    const match = headers.get("if-match");
    if ((headers.get("if-none-match") === "*" && current) || (match !== null && current?.etag !== match)) {
      return new Response("", { status: 412 });
    }
    this.put(key, body!);
    return new Response("", { headers: { etag: this.entries.get(key)!.etag } });
  }
}

export const fakeBlobs = new FakeBlobs();
