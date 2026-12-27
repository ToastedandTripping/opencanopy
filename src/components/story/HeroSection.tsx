"use client";

import { useEffect, useRef } from "react";
import { prefetchYearOverlays } from "@/lib/story/prefetch";
import { prefersReducedMotion } from "@/lib/a11y/reduced-motion";
import { PRICE_HOLT_DAUST_URL, PROVINCE_AREA_URL } from "@/lib/site-links";

function useRevealOnScroll() {
  const refs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const elements = refs.current.filter(Boolean) as HTMLDivElement[];
    if (!elements.length) return;

    if (prefersReducedMotion()) {
      elements.forEach((el) => el.classList.add("hero-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            (entry.target as HTMLElement).classList.add("hero-visible");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.3 }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (idx: number) => (el: HTMLDivElement | null) => {
    refs.current[idx] = el;
  };
}

export function HeroSection() {
  const setRef = useRevealOnScroll();

  useEffect(() => {
    prefetchYearOverlays();
  }, []);

  return (
    <section className="relative bg-[var(--color-surface-0)]">
      {/* Beat 1 — What Exists */}
      <div
        ref={setRef(0)}
        className="hero-beat hero-visible relative min-h-[100dvh] flex items-center justify-center px-6 pt-16 pb-28 overflow-hidden"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- static export with images.unoptimized: next/image adds wrapper markup with no benefit */}
        <img
          src="/images/story/old-growth-canopy.webp"
          alt="Looking up into an old-growth canopy, moss-covered branches and a red cedar trunk"
          className="absolute inset-0 w-full h-full object-cover brightness-[0.55] saturate-[0.85]"
          style={{ objectPosition: "50% 42%" }}
          loading="eager"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(10,10,12,0.60) 0%, rgba(10,10,12,0.25) 35%, rgba(10,10,12,0.35) 65%, rgba(10,10,12,1.0) 100%)",
          }}
        />
        <div className="relative z-10 max-w-3xl text-center">
          <p className="mb-4 text-sm text-zinc-300">
            OpenCanopy is a public map of BC&apos;s forests, built from the Province&apos;s own records.
          </p>
          <h1
            className="text-3xl md:text-5xl lg:text-6xl font-semibold text-white tracking-tight leading-[1.1]"
            style={{ fontFamily: "var(--font-display)" }}
          >
            British Columbia has a coastal rainforest known around the world, and
            an inland one that is globally unique.
          </h1>
          <p className="mt-3 text-xs text-zinc-400">
            <a
              href={PRICE_HOLT_DAUST_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-white transition-colors"
            >
              Price, Holt &amp; Daust, 2020
            </a>
          </p>
          <p className="mt-6 text-lg md:text-xl text-zinc-300">
            Some of its cedars are thought to be well over a thousand years old.
          </p>
        </div>

        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 flex flex-col items-center gap-3 z-10">
          <span className="text-[10px] text-zinc-400 uppercase tracking-[0.25em]">
            Scroll
          </span>
          <div className="w-px h-10 hero-pulse-line" />
        </div>
      </div>

      {/* Beat 2 — What's Being Lost */}
      <div
        ref={setRef(1)}
        className="hero-beat-2 relative min-h-[100dvh] flex items-center justify-center md:items-start md:justify-start px-6 overflow-hidden"
      >
        {/* Decorative fog texture — heavily dimmed so the loss figure stays the
            focal point; an offset crop of the Beat-3 fog so it reads as the fog
            emerging rather than a repeat. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- static export with images.unoptimized */}
        <img
          src="/images/story/hero-fog.webp"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-[0.16] brightness-[0.8]"
          style={{ objectPosition: "70% 45%" }}
          loading="lazy"
        />
        <div
          className="absolute inset-0"
          style={{
            // Sealed to full dark at the bottom (last 20%) so the hero→story-map
            // seam stays clean now that Beat 2 is the final hero panel before the
            // sticky map (Beat 3 moved to the CTA). Fog still reads through the middle.
            background:
              "linear-gradient(180deg, rgba(10,10,12,1.0) 0%, rgba(10,10,12,0.40) 45%, rgba(10,10,12,0.70) 80%, rgba(10,10,12,1.0) 100%)",
          }}
        />
        <div className="relative z-10 max-w-3xl text-center md:text-left md:pt-[20vh] md:pl-16">
          <p
            className="text-5xl md:text-7xl lg:text-8xl font-bold text-[#ef4444] tracking-tight"
            style={{ fontFamily: "var(--font-display)", fontVariantNumeric: "lining-nums" }}
          >
            5.7 million hectares
          </p>
          <p className="mt-6 text-lg md:text-xl text-zinc-400" style={{ fontVariantNumeric: "lining-nums" }}>
            The Province&apos;s cutblock record shows this much logged since 1950, an area{" "}
            <a
              href={PROVINCE_AREA_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:text-white transition-colors"
            >
              larger than Nova Scotia
            </a>
            .
          </p>
        </div>
      </div>
    </section>
  );
}
