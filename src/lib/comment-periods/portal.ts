/**
 * Calls to the Province's Forest Operations Map portal: bounded in time and
 * size, retried once, and never an exception to the caller. Every request sent
 * is one this client counts: a redirect is not followed. Once the portal says it
 * is being asked too often, nothing more is asked of it.
 */

export interface PortalLimits {
  base: string;
  userAgent: string;
  /** For each attempt. */
  callTimeoutMs: number;
  /** For everything this client does, from its creation. */
  budgetMs: number;
  maxBytes: number;
}

export interface PortalClient {
  /** The parsed reply, or undefined when it could not be had. */
  get(path: string): Promise<unknown>;
  /** Requests actually sent, retries included. */
  readonly calls: number;
}

const TOO_BIG = Symbol("reply over the size limit");

async function readCapped(response: Response, maxBytes: number): Promise<string | typeof TOO_BIG> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      return TOO_BIG;
    }
    text += decoder.decode(value, { stream: true });
  }
}

export function createPortalClient(limits: PortalLimits): PortalClient {
  const deadline = Date.now() + limits.budgetMs;
  let calls = 0;
  let toldToStop = false;

  return {
    get calls() {
      return calls;
    },
    async get(path) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const remaining = deadline - Date.now();
        if (remaining <= 0 || toldToStop) return undefined;
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), Math.min(limits.callTimeoutMs, remaining));
        try {
          calls += 1;
          const response = await fetch(limits.base + path, {
            headers: { "User-Agent": limits.userAgent, Accept: "application/json" },
            signal: abort.signal,
            redirect: "manual",
          });
          if (!response.ok) {
            await response.body?.cancel();
            // Asking again would only be redirected again.
            if (response.status >= 300 && response.status < 400) return undefined;
            if (response.status === 429) toldToStop = true;
            continue;
          }
          const text = await readCapped(response, limits.maxBytes);
          // Asking again would only send the same oversized reply.
          if (text === TOO_BIG) return undefined;
          return JSON.parse(text);
        } catch {
          // Network failure, timeout or bad JSON: one more attempt, if time remains.
        } finally {
          clearTimeout(timer);
        }
      }
      return undefined;
    },
  };
}
