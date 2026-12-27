"use client";

/**
 * Logging and road plans open for public comment.
 *
 * The chosen town lives in this component's memory and nowhere else: never in the
 * address, which the visit counter records. The only request it goes into is the
 * search box's own, to the geocoder.
 */

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FocusEvent } from "react";
import { SearchBar } from "@/components/ui/SearchBar";
import { prefersReducedMotion } from "@/lib/a11y/reduced-motion";
import { checkedWhen, groupByDeadline, groupByDistance, PORTAL_URL } from "@/lib/comment-periods/list";
import type { CommentPeriodRow, CommentPeriodsList, Position } from "@/lib/comment-periods/types";
import * as words from "@/lib/comment-periods/words";
import { Plans } from "./Plans";
import { useCommentList } from "./useCommentList";
import styles from "./comment.module.css";

/** Wide enough for the search and notes to stand beside the list. */
export const WIDE = "(min-width: 1024px)";
export const PHONE = "(max-width: 767px)";

function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", notify);
      return () => media.removeEventListener("change", notify);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

function scrollToSearch(element: HTMLElement | null) {
  element?.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

function CountLine({ list, rows, now }: { list: CommentPeriodsList; rows: CommentPeriodRow[]; now: Date }) {
  const { when, hours } = checkedWhen(list.checkedAt, now);
  return (
    <>
      <p>
        <b>{rows.length}</b> {words.openPlans(rows.length)} {words.LAST_CHECKED} {when}
        {hours !== null && <span className={styles.age}>{words.hoursAgo(hours)}</span>}.
      </p>
      {list.setAside > 0 && <p>{words.leftOut(list.setAside)}</p>}
    </>
  );
}

function PortalButton() {
  return (
    <a className={styles.button} href={PORTAL_URL} target="_blank" rel="noopener noreferrer">
      {words.PORTAL_LINK}
    </a>
  );
}

export function CommentPage() {
  const feed = useCommentList();
  const { view, now } = feed;
  const down = view === "off" || view === "unreachable";
  const wide = useMediaQuery(WIDE);

  const [town, setTown] = useState<{ name: string; at: Position } | null>(null);
  // The box reports the position and then the name.
  const chosenAt = useRef<Position | null>(null);
  const columns = useRef<HTMLDivElement>(null);
  // Without the list there is no box, so a town would have no way to be cleared.
  if (down && town) setTown(null);

  useEffect(() => {
    if (town) scrollToSearch(columns.current);
  }, [town]);

  // On a phone the keyboard would cover the results unless the box is at the top.
  const boxFocused = (event: FocusEvent) => {
    if (event.target instanceof HTMLInputElement && window.matchMedia(PHONE).matches) {
      scrollToSearch(columns.current);
    }
  };

  let notes = null;
  let undatedNotice = null;
  if (view === "list") {
    const undated = feed.rows.filter((row) => row.closedDate === null).length;
    if (undated > 0) {
      undatedNotice = <p className={styles.note}>{words.undatedNotice(undated, town === null)}</p>;
    }
    notes = { dates: <p className={styles.note}>{words.ABOUT_DATES}</p>, undated: undatedNotice };
  }

  return (
    <main className={styles.wrap}>
      <Link href="/" className={styles.back}>
        {words.BACK_LINK}
      </Link>
      <h1 className={styles.title}>{words.TITLE}</h1>

      <div className={down ? styles.outage : `${styles.slot} ${view === "loading" ? styles.needsJs : ""}`}>
        <div role="status">
          {view === "loading" && <p>{feed.slow ? words.STILL_LOADING : words.LOADING}</p>}
          {view === "list" && <CountLine list={feed.list} rows={feed.rows} now={now} />}
          {view === "off" && <p className={styles.message}>{words.SWITCHED_OFF}</p>}
          {view === "unreachable" && <p className={styles.message}>{words.UNREACHABLE}</p>}
        </div>
        {down && <PortalButton />}
      </div>
      <noscript>
        <div className={styles.outage}>
          <p className={styles.message}>{words.NEEDS_JAVASCRIPT}</p>
          <PortalButton />
        </div>
      </noscript>

      <p className={styles.why}>
        {words.EXPLANATION}
        {!down && (
          <>
            {" "}
            <span className={styles.needsJs}>{words.EXPLANATION_LIST}</span>
          </>
        )}
      </p>
      {/* Not in a <nav>: the visit counter logs every link in one. */}
      <a className={styles.jump} href="#useful">
        {words.USEFUL_HEADING}
      </a>

      <div ref={columns} className={down ? styles.single : styles.columns}>
        {!down && (
          <>
            <div className={`${styles.side} ${styles.needsJs}`}>
              <div onFocus={boxFocused}>
                <SearchBar
                  variant="page"
                  label={words.SEARCH_LABEL}
                  hint={words.SEARCH_HINT}
                  notFoundText={words.PLACE_NOT_FOUND}
                  onLocationSelect={(lng, lat) => {
                    chosenAt.current = [lng, lat];
                  }}
                  onPlaceName={(name) => {
                    if (chosenAt.current) setTown({ name, at: chosenAt.current });
                  }}
                  onClear={() => setTown(null)}
                />
              </div>
              <p role="status" className={styles.sorted}>
                {view === "list" && (town ? words.sortedByDistance(town.name) : words.SORTED_BY_DEADLINE)}
              </p>
              <p className={styles.geocoder}>{words.GEOCODER_NOTE}</p>
              {wide && notes?.dates}
              {wide && notes?.undated}
            </div>

            <div className={`${styles.list} ${styles.needsJs} ${view === "loading" ? styles.waiting : ""}`}>
              {view === "list" && (
                <Plans
                  groups={town ? groupByDistance(feed.rows, town.at) : groupByDeadline(feed.rows, now)}
                  town={town?.name ?? null}
                  now={now}
                  notes={wide || !notes ? null : { afterFirstGroup: notes.dates, aboveUndated: notes.undated }}
                />
              )}
            </div>
          </>
        )}

        <div className={styles.after}>
          {!down && <p className={styles.needsJs}>{words.NOT_HERE}</p>}
          <p>{words.WHO_WE_ARE}</p>
          <section className={styles.useful}>
            <h2 id="useful">{words.USEFUL_HEADING}</h2>
            {words.USEFUL.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </section>
        </div>
      </div>
    </main>
  );
}
