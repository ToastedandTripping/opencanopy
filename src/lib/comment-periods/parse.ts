/**
 * Reads the portal's replies. Every field that leaves here is picked by name, so
 * a reply's manager name, client number and description cannot come through.
 * What cannot be read is marked missing; nothing is guessed or defaulted.
 */

import { isCalendarDate } from "./dates";
import type { CommentPeriodRow, Position } from "./types";

type Json = Record<string, unknown>;

export const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null;

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

const OPEN_STATE = "Commenting Open";

/** A position inside British Columbia, rounded to two decimals, or null. */
export function position(geometry: unknown): Position | null {
  if (!isObject(geometry) || !Array.isArray(geometry.coordinates)) return null;
  const [lng, lat] = geometry.coordinates as unknown[];
  if (typeof lng !== "number" || typeof lat !== "number") return null;
  if (!(lng >= -140 && lng <= -113 && lat >= 47.5 && lat <= 60.5)) return null;
  return [Math.round(lng * 100) / 100, Math.round(lat * 100) / 100];
}

export type SummaryRow = Pick<CommentPeriodRow, "id" | "name" | "licensee" | "planType" | "point">;

export interface Summary {
  kept: SummaryRow[];
  /** Open rows with no id or name. */
  setAside: number;
  /** Rows in any other state. */
  notOpen: number;
  /** Open rows for a plan already listed. */
  repeated: number;
}

export function parseSummary(reply: unknown): Summary | null {
  if (!Array.isArray(reply) || reply.length === 0) return null;
  const summary: Summary = { kept: [], setAside: 0, notOpen: 0, repeated: 0 };
  // One row, and one call for its record, however often a plan is listed.
  const listed = new Set<number>();
  for (const row of reply as unknown[]) {
    if (!isObject(row) || row.workflowStateName !== OPEN_STATE) {
      summary.notOpen += 1;
      continue;
    }
    const id = row.id;
    const name = text(row.name);
    if (typeof id !== "number" || !Number.isInteger(id) || id <= 0 || name === null) {
      summary.setAside += 1;
      continue;
    }
    if (listed.has(id)) {
      summary.repeated += 1;
      continue;
    }
    listed.add(id);
    summary.kept.push({
      id,
      name,
      licensee: text(row.forestClientName),
      planType: text(row.projectPlanCode),
      point: position(row.geojson),
    });
  }
  return summary;
}

export type Detail = Pick<CommentPeriodRow, "district" | "openDate" | "closedDate" | "detail">;

export const MISSING_DETAIL: Detail = { district: null, openDate: null, closedDate: null, detail: "missing" };

export function parseDetail(reply: unknown, id: number): Detail {
  // A reply for some other plan would put that plan's deadline on this one.
  if (!isObject(reply) || reply.id !== id) return MISSING_DETAIL;
  const openDate = isCalendarDate(reply.commentingOpenDate) ? reply.commentingOpenDate : null;
  const closed = reply.commentingClosedDate;
  // Kept only when it can be checked: a real day, later than a real open date.
  const closedDate = isCalendarDate(closed) && openDate !== null && closed > openDate ? closed : null;
  return { district: isObject(reply.district) ? text(reply.district.name) : null, openDate, closedDate };
}
