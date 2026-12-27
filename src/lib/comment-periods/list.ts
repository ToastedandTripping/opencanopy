/**
 * What the comment-period page does with the list it is sent: reads the reply,
 * drops plans whose last day has passed, sorts and groups them, and says when the
 * list was read. No React, no DOM.
 */

import { bcDate, daysLeft, isCalendarDate, lastCommentDay } from "./dates";
import type { CommentPeriodRow, CommentPeriodsList, Position } from "./types";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** BC as dates.ts reads it: a fixed UTC-7. A test holds the two together. */
const BC_OFFSET_MS = 7 * HOUR_MS;

/** Older than this, the list shows its age. */
export const AGE_SHOWN_AFTER_MS = 4 * HOUR_MS;
/** Older than this, it is not shown at all. */
export const EXPIRES_AFTER_MS = DAY_MS;

// ── Reading the reply ───────────────────────────────────────

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

function position(value: unknown): Position | null {
  return Array.isArray(value) && value.length === 2 && value.every((n) => Number.isFinite(n))
    ? [value[0] as number, value[1] as number]
    : null;
}

/**
 * The list in a reply, or null when the reply is not one. An empty list is not
 * one: the page must never say there are no plans.
 */
export function readList(body: unknown): CommentPeriodsList | null {
  if (!isObject(body) || !Array.isArray(body.rows) || body.rows.length === 0) return null;
  const { checkedAt } = body;
  if (typeof checkedAt !== "string" || !Number.isFinite(Date.parse(checkedAt))) return null;
  const rows: CommentPeriodRow[] = [];
  for (const row of body.rows as unknown[]) {
    if (!isObject(row) || typeof row.id !== "number" || text(row.name) === null) return null;
    rows.push({
      id: row.id,
      name: row.name as string,
      licensee: text(row.licensee),
      planType: text(row.planType),
      point: position(row.point),
      district: text(row.district),
      openDate: text(row.openDate),
      // A date that is not a day would compare as passed and drop the plan unseen.
      closedDate: isCalendarDate(row.closedDate) ? row.closedDate : null,
    });
  }
  const setAside = typeof body.setAside === "number" && body.setAside > 0 ? body.setAside : 0;
  return {
    checkedAt,
    total: rows.length,
    rows,
    missingDetails: rows.filter((row) => row.closedDate === null).length,
    setAside,
  };
}

// ── Time ────────────────────────────────────────────────────

/** Plans still open to comment. One with no deadline is kept: nothing says it has closed. */
export function openRows(rows: CommentPeriodRow[], now: Date): CommentPeriodRow[] {
  return rows.filter((row) => row.closedDate === null || daysLeft(row.closedDate, now) >= 0);
}

export const isExpired = (checkedAt: string, now: Date) =>
  now.getTime() - Date.parse(checkedAt) > EXPIRES_AFTER_MS;

export function msToBcMidnight(now: Date): number {
  return DAY_MS - ((((now.getTime() - BC_OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS);
}

/** "today at 2:10 pm" in BC, and the whole hours since once it is over four. */
export function checkedWhen(checkedAt: string, now: Date): { when: string; hours: number | null } {
  const checked = new Date(checkedAt);
  const clock = new Date(checked.getTime() - BC_OFFSET_MS);
  const hour = clock.getUTCHours();
  const time = `${hour % 12 || 12}:${String(clock.getUTCMinutes()).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
  const age = now.getTime() - checked.getTime();
  return {
    when: `${bcDate(checked) < bcDate(now) ? "yesterday" : "today"} at ${time}`,
    hours: age > AGE_SHOWN_AFTER_MS ? Math.floor(age / HOUR_MS) : null,
  };
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** The last day to comment, "January 3". */
export function lastDayWords(closedDate: string): string {
  const [, month, day] = lastCommentDay(closedDate).split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}`;
}

// ── Distance ────────────────────────────────────────────────

const EARTH_KM = 6371;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Straight-line distance, over the ground. */
export function kmBetween([lngA, latA]: Position, [lngB, latB]: Position): number {
  const half =
    Math.sin(radians(latB - latA) / 2) ** 2 +
    Math.cos(radians(latA)) * Math.cos(radians(latB)) * Math.sin(radians(lngB - lngA) / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(half));
}

/** The distance as it is shown: the nearest 5 km, and 0 for anything under 5. */
export const kmShown = (km: number) => (km < 5 ? 0 : Math.round(km / 5) * 5);

// ── Grouping ────────────────────────────────────────────────

/** What a group of plans has in common, which is what its heading says. */
export type Heading =
  | { kind: "deadline"; closedDate: string; days: number }
  | { kind: "undated" }
  | { kind: "distance"; km: number }
  | { kind: "unlocated" };

export interface Group {
  /** Stable while the group's heading is. */
  key: string;
  heading: Heading;
  rows: CommentPeriodRow[];
}

/** Soonest first, undated last. Dates written `YYYY-MM-DD` sort as text. */
function byDeadline(a: CommentPeriodRow, b: CommentPeriodRow): number {
  const [x, y] = [a.closedDate ?? "~", b.closedDate ?? "~"];
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Neighbours with the same key share a group. */
function collect(entries: { key: string; heading: Heading; row: CommentPeriodRow }[]): Group[] {
  const groups: Group[] = [];
  for (const { key, heading, row } of entries) {
    const last = groups[groups.length - 1];
    if (last?.key === key) last.rows.push(row);
    else groups.push({ key, heading, rows: [row] });
  }
  return groups;
}

export function groupByDeadline(rows: CommentPeriodRow[], now: Date): Group[] {
  return collect(
    [...rows].sort(byDeadline).map((row) =>
      row.closedDate === null
        ? // Each undated plan has its own heading: they share no date.
          { key: `undated-${row.id}`, heading: { kind: "undated" }, row }
        : {
            key: `day-${row.closedDate}`,
            heading: { kind: "deadline", closedDate: row.closedDate, days: daysLeft(row.closedDate, now) },
            row,
          },
    ),
  );
}

export function groupByDistance(rows: CommentPeriodRow[], town: Position): Group[] {
  const placed = rows.map((row) => ({ row, km: row.point ? kmShown(kmBetween(town, row.point)) : Infinity }));
  placed.sort((a, b) => (a.km === b.km ? byDeadline(a.row, b.row) : a.km - b.km));
  return collect(
    placed.map(({ row, km }) =>
      km === Infinity
        ? { key: "unlocated", heading: { kind: "unlocated" }, row }
        : { key: `km-${km}`, heading: { kind: "distance", km }, row },
    ),
  );
}

// ── Links ───────────────────────────────────────────────────

/** The Province's public map of open plans. */
export const PORTAL_URL = "https://fom.nrs.gov.bc.ca/public/projects";

export const officialRecordUrl = (id: number) => `${PORTAL_URL}?id=${id}#details`;

/** Our map, centred on the plan's marker. */
export const areaMapUrl = ([lng, lat]: Position) => `/map#lat=${lat}&lng=${lng}&z=11`;
