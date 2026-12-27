/** What GET /api/comment-periods answers, shared by the function and the page. */

/** [longitude, latitude], rounded to two decimals (about a kilometre). */
export type Position = [number, number];

export interface CommentPeriodRow {
  id: number;
  name: string;
  /** Exactly as the Province records it. */
  licensee: string | null;
  planType: string | null;
  /** The Province's marker for the plan, where distance is measured to. Null: location not available. */
  point: Position | null;
  district: string | null;
  openDate: string | null;
  /**
   * The Province's closed date, the first day comments are NOT taken. Never show
   * it: show lastCommentDay(closedDate). Null: the deadline is not available.
   */
  closedDate: string | null;
  /** Set when the plan's record could not be read at all. */
  detail?: "missing";
}

export interface CommentPeriodsList {
  /** When the Province's list was read, ISO 8601 UTC. */
  checkedAt: string;
  total: number;
  rows: CommentPeriodRow[];
  /** Rows whose closedDate is null. */
  missingDetails: number;
  /** Summary rows left out for want of an id or a name. */
  setAside: number;
}

/**
 * The body of a 503 (and of the 400 for a query string).
 *
 * "off" is the switch turned off on purpose, which a monitor may call healthy.
 * "switch-unreadable" takes the list down the same way, but nobody asked for it,
 * so a monitor must not.
 */
export interface CommentPeriodsUnavailable {
  reason: "off" | "switch-unreadable" | "unavailable";
}
