"use client";

/**
 * The list as this browser holds it: asked for on arrival, asked again each
 * minute while the page is in view, and read against the clock.
 */

import { useEffect, useState } from "react";
import { isExpired, msToBcMidnight, openRows, readList } from "@/lib/comment-periods/list";
import type { CommentPeriodRow, CommentPeriodsList } from "@/lib/comment-periods/types";

export const API_PATH = "/api/comment-periods";
export const ASK_EVERY_MS = 60_000;
export const SLOW_AFTER_MS = 10_000;
/** The function is stopped at 60 s, so a request older than this has no answer coming. */
export const GIVE_UP_MS = 65_000;

type Answer = { kind: "list"; list: CommentPeriodsList } | { kind: "off" } | { kind: "failed" };

async function ask(signal: AbortSignal): Promise<Answer> {
  try {
    const response = await fetch(API_PATH, { signal });
    const body: unknown = await response.json();
    if (response.ok) {
      const list = readList(body);
      return list ? { kind: "list", list } : { kind: "failed" };
    }
    const reason = (body as { reason?: unknown } | null)?.reason;
    return reason === "off" || reason === "switch-unreadable" ? { kind: "off" } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}

type Held =
  | { status: "loading" }
  | { status: "off" }
  | { status: "unreachable" }
  | { status: "list"; list: CommentPeriodsList };

/**
 * A failed re-ask leaves what is on screen alone: a phone losing its signal has
 * not made the list it holds any less true, and its age is shown and limited.
 */
function after(held: Held, answer: Answer): Held {
  if (answer.kind === "list") return { status: "list", list: answer.list };
  if (answer.kind === "off") return { status: "off" };
  return held.status === "loading" ? { status: "unreachable" } : held;
}

export type CommentList = { slow: boolean; now: Date } & (
  | { view: "loading" | "off" | "unreachable" }
  | { view: "list"; list: CommentPeriodsList; rows: CommentPeriodRow[] }
);

export function useCommentList(): CommentList {
  const [held, setHeld] = useState<Held>({ status: "loading" });
  const [slow, setSlow] = useState(false);
  // Read only once there is a list, so the built HTML does not depend on it.
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let gone = false;
    let asking: AbortController | null = null;
    let midnight: ReturnType<typeof setTimeout>;

    const tick = () => setNow(new Date());

    const check = async () => {
      if (asking) return;
      const abort = new AbortController();
      asking = abort;
      const giveUp = setTimeout(() => abort.abort(), GIVE_UP_MS);
      const answer = await ask(abort.signal);
      clearTimeout(giveUp);
      asking = null;
      if (gone) return;
      tick();
      setHeld((current) => after(current, answer));
    };

    // Rows are read against the clock again at once, whatever the reply takes.
    const recheck = () => {
      tick();
      void check();
    };
    const recheckIfInView = () => {
      if (document.visibilityState === "visible") recheck();
    };
    // A page restored by Back comes with its old list.
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) recheck();
    };
    // Rows drop off as BC's day turns, not at the next minute.
    const awaitMidnight = () => {
      midnight = setTimeout(() => {
        tick();
        awaitMidnight();
      }, msToBcMidnight(new Date()));
    };

    void check();
    awaitMidnight();
    const slowly = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    const every = setInterval(recheckIfInView, ASK_EVERY_MS);
    document.addEventListener("visibilitychange", recheckIfInView);
    window.addEventListener("pageshow", restored);

    return () => {
      gone = true;
      asking?.abort();
      clearTimeout(midnight);
      clearTimeout(slowly);
      clearInterval(every);
      document.removeEventListener("visibilitychange", recheckIfInView);
      window.removeEventListener("pageshow", restored);
    };
  }, []);

  if (held.status !== "list") return { view: held.status, slow, now };
  const { list } = held;
  const rows = isExpired(list.checkedAt, now) ? [] : openRows(list.rows, now);
  // Too old, or every plan's last day has passed: not shown, and never as none.
  return rows.length === 0 ? { view: "unreachable", slow, now } : { view: "list", list, rows, slow, now };
}
