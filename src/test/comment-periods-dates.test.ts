// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { bcDate, daysLeft, isCalendarDate, lastCommentDay } from "../lib/comment-periods/dates";

/**
 * The Province's closed date is the first day comments are no longer taken.
 * For a plan closed 2027-01-04 the last day is January 3, until midnight in BC
 * (UTC-7 all year).
 */
const CLOSED = "2027-01-04";

const AT = {
  oneDayLeft: new Date("2027-01-03T06:59:00Z"), // Jan 2, 11:59 pm in BC
  lastMinute: new Date("2027-01-04T06:59:00Z"), // Jan 3, 11:59 pm in BC
  over: new Date("2027-01-04T07:00:00Z"), // Jan 4, midnight in BC
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("lastCommentDay", () => {
  it("is the day before the Province's closed date", () => {
    expect(lastCommentDay(CLOSED)).toBe("2027-01-03");
  });

  it("crosses month, year and leap-day boundaries", () => {
    expect(lastCommentDay("2027-01-01")).toBe("2026-12-31");
    expect(lastCommentDay("2027-03-01")).toBe("2027-02-28");
    expect(lastCommentDay("2028-03-01")).toBe("2028-02-29");
  });
});

// Node re-reads TZ when it is assigned, so the same instants can be read under
// different machine zones. The offset check below proves the zone really moved.
describe.each([
  ["America/Toronto", 300],
  ["Europe/London", 0],
  ["UTC", 0],
])("with the machine set to %s", (zone, januaryOffset) => {
  it("reads the same days left at each instant", () => {
    vi.stubEnv("TZ", zone);
    expect(new Date("2027-01-15T12:00:00Z").getTimezoneOffset()).toBe(januaryOffset);

    expect(daysLeft(CLOSED, AT.oneDayLeft)).toBe(1);
    expect(daysLeft(CLOSED, AT.lastMinute)).toBe(0); // "Today is the last day to comment"
    expect(daysLeft(CLOSED, AT.over)).toBe(-1); // past: the row is hidden
    expect(lastCommentDay(CLOSED)).toBe("2027-01-03");
  });
});

describe("bcDate", () => {
  it("turns over at 07:00 UTC, winter and summer alike", () => {
    expect(bcDate(new Date("2027-01-04T06:59:59Z"))).toBe("2027-01-03");
    expect(bcDate(new Date("2027-01-04T07:00:00Z"))).toBe("2027-01-04");
    expect(bcDate(new Date("2027-07-04T06:59:59Z"))).toBe("2027-07-03");
    expect(bcDate(new Date("2027-07-04T07:00:00Z"))).toBe("2027-07-04");
  });
});

describe("isCalendarDate", () => {
  it("accepts a real YYYY-MM-DD day and nothing else", () => {
    expect(isCalendarDate("2027-01-04")).toBe(true);
    expect(isCalendarDate("2028-02-29")).toBe(true);
    for (const bad of [
      "2027-02-29",
      "2027-13-01",
      "2027-1-4",
      "2027-01-04T00:00:00Z",
      " 2027-01-04",
      "January 4, 2027",
      "",
      null,
      undefined,
      20270104,
    ]) {
      expect(isCalendarDate(bad), String(bad)).toBe(false);
    }
  });
});
