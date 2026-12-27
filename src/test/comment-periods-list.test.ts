/** The page's reading, sorting and clock arithmetic. */

import { describe, expect, it } from "vitest";
import { parseHash } from "@/hooks/useMapState";
import { bcDate } from "@/lib/comment-periods/dates";
import {
  areaMapUrl,
  groupByDistance,
  kmBetween,
  kmShown,
  lastDayWords,
  msToBcMidnight,
  officialRecordUrl,
  openRows,
  readList,
} from "@/lib/comment-periods/list";
import type { CommentPeriodRow } from "@/lib/comment-periods/types";

const row = (over: Partial<CommentPeriodRow> = {}): CommentPeriodRow => ({
  id: 1,
  name: "Invented Plan",
  licensee: null,
  planType: null,
  point: [-122, 51],
  district: null,
  openDate: "2026-12-05",
  closedDate: "2027-01-04",
  ...over,
});

const reply = (rows: unknown[], over: Record<string, unknown> = {}) => ({
  checkedAt: "2026-12-26T21:10:00.000Z",
  rows,
  setAside: 0,
  ...over,
});

describe("reading the reply", () => {
  it.each([
    ["nothing", null],
    ["no rows", { checkedAt: "2026-12-26T21:10:00.000Z" }],
    ["an empty list", reply([])],
    ["no checked time", reply([row()], { checkedAt: undefined })],
    ["a checked time that is not one", reply([row()], { checkedAt: "lately" })],
    ["a row without a name", reply([row(), row({ name: "" })])],
    ["a row without an id", reply([{ ...row(), id: "7" }])],
  ])("is not a list with %s", (_what, body) => {
    expect(readList(body)).toBeNull();
  });

  it.each([
    ["a position of one number", [-122]],
    ["text for a position", "51,-122"],
    ["a position that is not numbers", [null, 51]],
  ])("keeps a row with %s, without a location", (_what, point) => {
    expect(readList(reply([{ ...row(), point }]))!.rows[0].point).toBeNull();
  });

  it("keeps a row whose closing date is not a day, without a deadline", () => {
    const list = readList(reply([row({ closedDate: "2027-02-30" })]))!;
    expect(list.rows[0].closedDate).toBeNull();
    expect(openRows(list.rows, new Date("2030-01-01T00:00:00Z"))).toHaveLength(1);
  });
});

describe("the clock", () => {
  it("turns BC's day at the same instant as the deadline rule does", () => {
    for (const instant of ["2027-01-04T06:59:59.999Z", "2027-07-04T06:59:59.999Z", "2027-01-04T00:00:00Z"]) {
      const now = new Date(instant);
      const midnight = new Date(now.getTime() + msToBcMidnight(now));
      expect(bcDate(new Date(midnight.getTime() - 1))).toBe(bcDate(now));
      expect(bcDate(midnight)).not.toBe(bcDate(now));
    }
  });

  it("waits a whole day from midnight itself, never zero", () => {
    expect(msToBcMidnight(new Date("2027-01-04T07:00:00Z"))).toBe(86_400_000);
  });

  it.each([
    ["2027-01-01", "December 31"],
    ["2027-03-01", "February 28"],
    ["2028-03-01", "February 29"],
  ])("names the last day before %s as %s", (closed, words) => {
    expect(lastDayWords(closed)).toBe(words);
  });
});

describe("distance", () => {
  it("is over the ground, so a degree of longitude is shorter than one of latitude", () => {
    expect(kmBetween([-122, 51], [-122, 52])).toBeCloseTo(111.2, 1);
    expect(kmBetween([-122, 60], [-121, 60])).toBeCloseTo(55.6, 1);
    expect(kmBetween([-122, 51], [-122, 51])).toBe(0);
  });

  it.each([
    [0, 0],
    [4.99, 0],
    [5, 5],
    [7.49, 5],
    [7.5, 10],
    [34, 35],
    [1083, 1085],
  ])("shows %f km as %i", (km, shown) => {
    expect(kmShown(km)).toBe(shown);
  });

  it("orders a distance by its number, not its digits", () => {
    const at = (id: number, degrees: number) => row({ id, point: [-122, 51 + degrees] });
    const groups = groupByDistance([at(1, 1), at(2, 0.1), at(3, 9)], [-122, 51]);
    expect(groups.flatMap((g) => g.rows.map((r) => r.id))).toEqual([2, 1, 3]);
  });
});

describe("links", () => {
  it("point at the plan's record and at the plan's marker", () => {
    expect(officialRecordUrl(90688)).toBe("https://fom.nrs.gov.bc.ca/public/projects?id=90688#details");
    expect(areaMapUrl([-121.94, 50.69])).toBe("/map#lat=50.69&lng=-121.94&z=11");
  });

  it("open the map there, as the map reads its address", () => {
    window.location.hash = areaMapUrl([-121.94, 50.69]).split("#")[1];
    expect(parseHash()).toMatchObject({ lat: 50.69, lng: -121.94, zoom: 11 });
    window.location.hash = "";
  });
});
