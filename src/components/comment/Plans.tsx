"use client";

/**
 * The list itself. What it is sorted by is lifted out of the rows and heads each
 * group: a last day until a town is chosen, a distance after.
 */

import { Fragment, type ReactNode } from "react";
import { daysLeft } from "@/lib/comment-periods/dates";
import { areaMapUrl, lastDayWords, officialRecordUrl, type Group, type Heading } from "@/lib/comment-periods/list";
import type { CommentPeriodRow } from "@/lib/comment-periods/types";
import * as words from "@/lib/comment-periods/words";
import styles from "./comment.module.css";

const CLOCK_TIME = "11:59 pm";

/** The last-day sentence wraps, but never inside the time. */
function LastDay() {
  const [before, rest = ""] = words.LAST_DAY.split(CLOCK_TIME);
  return (
    <>
      {before}
      <span className={styles.whole}>{CLOCK_TIME}</span>
      {rest}
    </>
  );
}

function CommentBy({ closedDate, days }: { closedDate: string; days: number }) {
  return (
    <>
      <span>{words.COMMENT_BY}</span> <b>{lastDayWords(closedDate)},</b> <span>{words.CLOSING_TIME}</span>{" "}
      <span className={styles.left}>
        {words.WITH} <b className={days === 1 ? styles.oneDay : undefined}>{words.daysLeftWords(days)}</b>
      </span>
    </>
  );
}

function headingClass(heading: Heading): string {
  if (heading.kind === "undated" || heading.kind === "unlocated") return `${styles.key} ${styles.plain}`;
  if (heading.kind === "deadline" && heading.days === 0) return `${styles.key} ${styles.today}`;
  return styles.key;
}

function HeadingWords({ heading, town }: { heading: Heading; town: string | null }) {
  switch (heading.kind) {
    case "deadline":
      return heading.days === 0 ? <LastDay /> : <CommentBy closedDate={heading.closedDate} days={heading.days} />;
    case "undated":
      return words.NO_DEADLINE;
    case "unlocated":
      return words.NO_LOCATION;
    case "distance":
      return (
        <>
          <span>{heading.km === 0 ? words.DISTANCE_UNDER : words.DISTANCE_ABOUT}</span>{" "}
          <b>{(heading.km || 5).toLocaleString("en-CA")} km</b>{" "}
          <span className={styles.from}>{words.distanceFrom(town ?? "")}</span>
        </>
      );
  }
}

/** The deadline inside a row, once a town has taken the headings for distance. */
function RowDeadline({ closedDate, now }: { closedDate: string | null; now: Date }) {
  if (closedDate === null) return <p className={`${styles.deadline} ${styles.undated}`}>{words.NO_DEADLINE}</p>;
  const days = daysLeft(closedDate, now);
  return (
    <p className={styles.deadline}>
      {days === 0 ? (
        <span className={styles.tag}>
          <LastDay />
        </span>
      ) : (
        <CommentBy closedDate={closedDate} days={days} />
      )}
    </p>
  );
}

interface RowProps {
  row: CommentPeriodRow;
  town: string | null;
  now: Date;
  /** The first row that needs the words explained. */
  explainTimberSales: boolean;
}

function Row({ row, town, now, explainTimberSales }: RowProps) {
  const nameId = `plan-${row.id}`;
  const recordId = `record-${row.id}`;
  const mapId = `area-${row.id}`;
  return (
    <li className={styles.row}>
      <h3 id={nameId} className={styles.name}>
        {/* The dot ends the name's line; it never starts the next. */}
        {row.name}
        {"\u00a0"}
        <span className={styles.dot}>·</span>{" "}
        <span className={styles.number}>
          {words.PLAN_NUMBER_PREFIX} {row.id}
        </span>
      </h3>
      {town !== null && <RowDeadline closedDate={row.closedDate} now={now} />}
      {row.licensee && (
        <p className={styles.holder}>
          {words.PROPOSED_BY} <span>{row.licensee}</span>
        </p>
      )}
      {explainTimberSales && <p className={styles.timberSales}>{words.TIMBER_SALES}</p>}
      {row.district && <p className={styles.district}>{words.district(row.district)}</p>}
      <div className={styles.links}>
        {/* The visible words never carry the plan's name: the visit counter records link text. */}
        <a
          id={recordId}
          aria-labelledby={`${recordId} ${nameId}`}
          className={styles.record}
          href={officialRecordUrl(row.id)}
          target="_blank"
          rel="noopener noreferrer"
        >
          {words.OFFICIAL_RECORD}
        </a>
        {row.point ? (
          // A plain link in the same tab, so Back can restore the list and town.
          <a id={mapId} aria-labelledby={`${mapId} ${nameId}`} className={styles.mapLink} href={areaMapUrl(row.point)}>
            <u>{words.MAP_LINK}</u> {words.MAP_LINK_NOTE}
          </a>
        ) : (
          // After a town search the heading has already said it.
          town === null && <p className={styles.mapLink}>{words.NO_LOCATION}</p>
        )}
      </div>
    </li>
  );
}

interface PlansProps {
  groups: Group[];
  town: string | null;
  now: Date;
  /** The notes that sit among the groups when there is no column beside them. */
  notes: { afterFirstGroup: ReactNode; aboveUndated: ReactNode } | null;
}

export function Plans({ groups, town, now, notes }: PlansProps) {
  const timberSales = groups
    .flatMap((group) => group.rows)
    .find((row) => /timber sales manager/i.test(row.licensee ?? ""));
  const firstUndated = groups.findIndex((group) => group.heading.kind === "undated");
  // Where a town has sorted the list there is no run of undated plans to sit above.
  const noticeAfterFirst = notes !== null && firstUndated === -1;

  return groups.map((group, index) => (
    <Fragment key={group.key}>
      {index === firstUndated && notes?.aboveUndated}
      <section className={styles.group} aria-labelledby={`plans-${group.key}`}>
        <h2 id={`plans-${group.key}`} className={headingClass(group.heading)}>
          <HeadingWords heading={group.heading} town={town} />
        </h2>
        {/* Safari drops list meaning from an unstyled list without the role. */}
        <ul role="list">
          {group.rows.map((row) => (
            <Row key={row.id} row={row} town={town} now={now} explainTimberSales={row === timberSales} />
          ))}
        </ul>
      </section>
      {index === 0 && notes?.afterFirstGroup}
      {index === 0 && noticeAfterFirst && notes.aboveUndated}
    </Fragment>
  ));
}
