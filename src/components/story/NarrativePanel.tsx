"use client";

import { prefersReducedMotion } from "@/lib/a11y/reduced-motion";
import { LinkedText } from "@/components/ui/LinkedText";
import type { SourceLink } from "@/lib/site-links";

interface NarrativePanelProps {
  heading: string;
  subheading?: string;
  body?: string;
  bodyLink?: SourceLink;
  addendum?: string;
  citation?: string;
  citationLink?: SourceLink;
  active: boolean;
  position: "left" | "center";
  children?: React.ReactNode;
}

export function NarrativePanel({
  heading,
  subheading,
  body,
  bodyLink,
  addendum,
  citation,
  citationLink,
  active,
  position,
  children,
}: NarrativePanelProps) {
  const positionClasses =
    position === "center"
      ? "flex items-end md:items-center justify-center pb-[max(2rem,env(safe-area-inset-bottom,2rem))] md:pb-0"
      : "flex items-end md:items-center justify-start pb-[max(2rem,env(safe-area-inset-bottom,2rem))] md:pb-0";

  const cardPositionClasses =
    position === "center"
      ? "max-w-lg mx-auto text-center"
      : "max-w-md ml-6 mr-6 md:ml-12 md:mr-0";

  // Transition styles gated on prefers-reduced-motion.
  // When reduced motion is preferred: no animation, just instant opacity snap.
  // This applies to ALL chapters.
  const cardStyle = prefersReducedMotion()
    ? {
        opacity: active ? 1 : 0,
        transform: "none",
        transition: "none",
      }
    : {
        opacity: active ? 1 : 0,
        transform: active ? "none" : "translateY(12px)",
        transition: active
          ? "opacity 500ms cubic-bezier(0.16, 1, 0.3, 1), transform 500ms cubic-bezier(0.16, 1, 0.3, 1)"
          : "opacity 200ms cubic-bezier(0.4, 0, 1, 1), transform 200ms cubic-bezier(0.4, 0, 1, 1)",
      };

  // A faded card must not take taps on its links. It stays in the accessibility tree.
  return (
    <div
      className={`pointer-events-none absolute inset-0 z-10 ${positionClasses}`}
    >
      <div
        className={`${active ? "pointer-events-auto" : "pointer-events-none"} bg-[var(--color-surface-overlay)] backdrop-blur-xl border border-white/[0.12] rounded-2xl p-8 narrative-panel ${cardPositionClasses}`}
        style={cardStyle}
      >
        <h2
          className="text-2xl md:text-3xl font-semibold text-white tracking-normal"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {heading}
        </h2>
        {subheading && (
          <p className="mt-3 text-lg text-zinc-300">{subheading}</p>
        )}
        {body && (
          <p className="mt-4 text-base text-zinc-400 leading-relaxed">
            <LinkedText text={body} link={bodyLink} />
          </p>
        )}
        {addendum && (
          <p className="mt-3 text-base text-zinc-400 leading-relaxed">{addendum}</p>
        )}
        {citation && (
          <p className="mt-4 text-xs text-zinc-400 italic">
            <cite>
              <LinkedText text={citation} link={citationLink} />
            </cite>
          </p>
        )}
        {children && <div className="mt-6">{children}</div>}
      </div>
    </div>
  );
}
