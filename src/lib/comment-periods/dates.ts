/**
 * The one place the comment deadline is worked out.
 *
 * The Province's `commentingClosedDate` is the first day comments are NOT taken:
 * the last day to comment is the day before, until 11:59 pm Pacific. BC is read
 * as a fixed UTC-7, on purpose, and never through `America/Vancouver`: most of
 * the province stopped changing its clocks in March 2026, and older devices
 * still hold the UTC-8 winter rule.
 */

const DAY_MS = 86_400_000;
const BC_OFFSET_MS = 7 * 3_600_000;

/** Midnight UTC of a `YYYY-MM-DD` string. Calendar arithmetic only. */
function dayStart(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

function toDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** A real day written `YYYY-MM-DD`; "2027-02-29" is not one. */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = dayStart(value);
  return Number.isFinite(ms) && toDay(ms) === value;
}

/**
 * The last day a comment is taken, from the Province's closed date. Nothing else
 * may do this subtraction.
 */
export function lastCommentDay(closedDate: string): string {
  return toDay(dayStart(closedDate) - DAY_MS);
}

/** Today's date in BC. */
export function bcDate(instant: Date): string {
  return toDay(instant.getTime() - BC_OFFSET_MS);
}

/** Whole days until the last day to comment: 0 on that day, negative once it has passed. */
export function daysLeft(closedDate: string, now: Date): number {
  return (dayStart(lastCommentDay(closedDate)) - dayStart(bcDate(now))) / DAY_MS;
}
