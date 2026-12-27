/**
 * A pretend Forest Operations Map portal. The shapes follow the real replies;
 * every name, number and position here is invented, and should stay that way.
 *
 * The SENTINEL values stand where a reply carries a manager's name, a client
 * number, a description, or could one day carry a way to reach someone, so a
 * test can prove none of them comes out.
 */

export const SENTINELS = {
  manager: "SENTINEL-MANAGER-NAME",
  clientNumber: "SENTINEL-CLIENT-NUMBER",
  description: "SENTINEL-DESCRIPTION",
  email: "sentinel@example.invalid",
  address: "SENTINEL-STREET-ADDRESS",
};

export interface FakePlan {
  summary: Record<string, unknown>;
  detail: Record<string, unknown>;
}

export function fakePlan(index: number): FakePlan {
  const id = 90000 + index;
  const name = `Invented Plan ${index}`;
  return {
    summary: {
      id,
      name,
      geojson: { type: "Point", coordinates: [-123.456789, 50.987654] },
      projectPlanCode: "FSP",
      forestClientName: "EXAMPLE TIMBER LTD.",
      workflowStateName: "Commenting Open",
      email: SENTINELS.email,
      address: SENTINELS.address,
    },
    detail: {
      id,
      name,
      commentingOpenDate: "2027-01-02",
      commentingClosedDate: "2027-02-01",
      district: { id: 1, name: "Example Natural Resource District" },
      forestClient: { id: SENTINELS.clientNumber, name: "EXAMPLE TIMBER LTD." },
      bctsMgrName: SENTINELS.manager,
      description: SENTINELS.description,
      email: SENTINELS.email,
      address: SENTINELS.address,
    },
  };
}

export const fakePlans = (count: number): FakePlan[] => Array.from({ length: count }, (_, i) => fakePlan(i));

/** "other" is anything the list has no business asking for. */
export type CallKind = "summary" | "detail" | "other";

export interface PortalCall {
  kind: CallKind;
  id: number | null;
  url: string;
  headers: Headers;
  at: number;
}

export type PortalReply = Response | "network-error" | "hang" | undefined;

/** Stands in for `fetch`. `override` answers a call itself; undefined means the normal reply. */
export class FakePortal {
  calls: PortalCall[] = [];
  down = false;
  override: (call: PortalCall) => PortalReply | Promise<PortalReply> = () => undefined;
  private inFlight = 0;
  maxInFlight = 0;

  constructor(public plans: FakePlan[]) {}

  count(kind?: CallKind): number {
    return kind ? this.calls.filter((call) => call.kind === kind).length : this.calls.length;
  }

  /** The addresses asked for that are neither the list of open plans nor a plan's record. */
  strays(): string[] {
    return this.calls.filter((call) => call.kind === "other").map((call) => call.url);
  }

  fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input instanceof Request ? input.url : input);
    const detail = /\/api\/project\/(\d+)$/.exec(url);
    const summary = url.endsWith("/api/project/publicSummary?includeCommentOpen=true&includePostCommentOpen=false");
    // Recorded, never thrown: the portal client would swallow the throw and hide the call.
    const kind: CallKind = detail ? "detail" : summary ? "summary" : "other";
    const id = detail ? Number(detail[1]) : null;
    const call: PortalCall = { kind, id, url, headers: new Headers(init?.headers), at: Date.now() };
    this.calls.push(call);
    this.inFlight += 1;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    try {
      await Promise.resolve();
      const own = await this.override(call);
      if (own === "network-error" || this.down) throw new TypeError("fetch failed");
      if (own === "hang") {
        return await new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        });
      }
      if (own && own.status >= 300 && own.status < 400) {
        if (init?.redirect === "manual") return own;
        if (init?.redirect === "error") throw new TypeError("unexpected redirect");
        return await this.fetch(own.headers.get("location")!, init);
      }
      if (own) return own;
      const body =
        kind === "summary"
          ? this.plans.map((plan) => plan.summary)
          : this.plans.find((plan) => plan.summary.id === id)?.detail;
      return body === undefined ? new Response("", { status: 404 }) : Response.json(body);
    } finally {
      this.inFlight -= 1;
    }
  };
}
