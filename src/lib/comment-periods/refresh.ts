/**
 * Builds the whole list from the portal, or says why it will not. An empty or
 * badly broken list is a failure, never a list: the page must not read an outage
 * as "nothing is planned".
 */

import { MISSING_DETAIL, parseDetail, parseSummary } from "./parse";
import { AT_ONCE, pooled } from "./pool";
import type { PortalClient } from "./portal";
import type { CommentPeriodRow, CommentPeriodsList } from "./types";

const SUMMARY_PATH = "/project/publicSummary?includeCommentOpen=true&includePostCommentOpen=false";

/**
 * About 100 plans are open for comment at a time. This is the most records one
 * refresh will ask for, so that the number of calls has a fixed ceiling whatever
 * the list of plans says. A longer list is a failed refresh.
 */
export const MAX_PLANS = 250;

/**
 * `records` is how many plans' records it set out to read: 0 when the list of
 * plans itself would not do. `repeated` counts its rows for a plan already listed.
 */
export type Refresh = { records: number; repeated: number } & (
  | { ok: true; list: CommentPeriodsList }
  | { ok: false; why: string; missingDetails: number }
);

/** More than a fifth. */
const tooMany = (bad: number, of: number) => bad * 5 > of;

/** Asks for the summary, then each open plan's record, and nothing else. */
export async function refresh(portal: PortalClient): Promise<Refresh> {
  const startedAt = new Date();
  const summary = parseSummary(await portal.get(SUMMARY_PATH));
  if (!summary) return { ok: false, records: 0, repeated: 0, why: "summary failed or empty", missingDetails: 0 };
  const { kept, setAside, notOpen, repeated } = summary;
  const unread = (why: string) => ({ ok: false as const, records: 0, repeated, why, missingDetails: 0 });
  if (kept.length === 0 || tooMany(setAside + notOpen, kept.length + setAside + notOpen)) {
    return unread(`summary rows set aside=${setAside} not open=${notOpen}`);
  }
  if (kept.length > MAX_PLANS) return unread(`${kept.length} open plans, more than ${MAX_PLANS}`);
  const records = kept.length;

  const readDetail = async ({ id }: { id: number }) => {
    const reply = await portal.get(`/project/${id}`);
    return reply === undefined ? MISSING_DETAIL : parseDetail(reply, id);
  };
  const first = await pooled(kept.slice(0, AT_ONCE), readDetail);
  if (first.every((detail) => detail.detail === "missing")) {
    return { ok: false, records, repeated, why: "first records all failed", missingDetails: first.length };
  }
  const details = [...first, ...(await pooled(kept.slice(AT_ONCE), readDetail))];
  const missingDetails = details.filter((detail) => detail.closedDate === null).length;
  if (tooMany(missingDetails, records)) {
    return { ok: false, records, repeated, why: "too many deadlines missing", missingDetails };
  }

  const rows: CommentPeriodRow[] = kept.map((row, i) => ({ ...row, ...details[i] }));
  return {
    ok: true,
    records,
    repeated,
    list: { checkedAt: startedAt.toISOString(), total: rows.length, rows, missingDetails, setAside },
  };
}
