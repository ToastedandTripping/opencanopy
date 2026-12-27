/**
 * Scrollytelling chapter definitions.
 *
 * Each chapter drives a camera keyframe, layer configuration, and
 * narrative text for the story map.
 */

import {
  PRICE_HOLT_DAUST_URL,
  WILDFIRE_SEASONS_URL,
  type SourceLink,
} from "@/lib/site-links";

export interface ChapterCamera {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
}

export interface ChapterLayer {
  id: string;
  opacity: number;
}

export interface ChapterTimelineScrub {
  start: number;
  end: number;
}

/** Which pre-rendered image-overlay a chapter shows, and how. */
export type OverlayImageMode = "scrubbed" | "static";

export interface ChapterOverlay {
  /** Image source: cutblock red or wildfire amber. */
  source: "cutblocks" | "fire";
  /** scrubbed = image follows the scrub year; static = fixed staticYear. */
  mode: OverlayImageMode;
  /** Required when mode==="static" (e.g. scars=range.end). */
  staticYear?: number;
  /** Target raster-opacity 0..0.85. */
  opacity: number;
  /** Scroll-coupled fade window [startProg,endProg]; opacity ramps 0→opacity across it. */
  fadeIn?: [number, number];
}

export interface Chapter {
  id: string;
  heading: string;
  subheading?: string;
  body?: string;
  /** A phrase in `body` that links to its source. */
  bodyLink?: SourceLink;
  /** A second paragraph under the body. */
  addendum?: string;
  /** Source citation rendered small under the body (e.g. the closing stat). */
  citation?: string;
  citationLink?: SourceLink;
  /** Held over the map for as long as the cutblock red is on screen. */
  redCaption?: string;
  camera: ChapterCamera;
  layers: ChapterLayer[];
  timelineScrub?: ChapterTimelineScrub;
  /**
   * Progress fraction [0,1] at which scrubbing begins. Before it, the beat
   * HOLDS: no year counter, scrubbed overlays pinned to their start year (and
   * typically faded out) so the panel text can land before the data moves.
   * Defaults to 0 (scrub from the top).
   */
  scrubStart?: number;
  /** Which cumulative-area scrub table maps scroll progress → year (scrub beats only). */
  scrubTable?: "cutblocks" | "fire";
  /**
   * Blend the scrubTable's cumulative-area pacing toward LINEAR, 0..1.
   * 0 = pure cumulative (early near-empty decades compress to nothing);
   * 1 = pure linear (every year equal time). A middle value gives the sparse
   * early decades enough scroll to read while still trimming the long tail.
   * Ignored when there's no scrubTable.
   */
  scrubBlend?: number;
  /** Per-chapter image overlays (red cutblocks / amber fire), opacity decoupled from yearFilter. */
  overlays?: ChapterOverlay[];
  /** Small label under the year counter (e.g. "wildfires"). */
  counterLabel?: string;
  /** Scroll spacer height in vh units */
  scrollHeight: number;
  /**
   * When true, activates the binary end-reveal raster (the ending chapter).
   * Hides the forest-base (binary carries old-growth color now). The raster's
   * opacity is managed per-frame by useScrollytelling + the StoryMap binary effect
   * — NOT by applyLayerVisibility.
   */
  revealBinary?: boolean;
  /**
   * Scroll-progress window [startProg, endProg] over which story-binary-reveal
   * fades from 0 → 0.85. When omitted but revealBinary=true, binary is at 0.85
   * immediately on chapter enter. Works like overlay `fadeIn`.
   */
  revealBinaryFadeIn?: [number, number];
}

/** The accumulation sequence is flat, top-down, province-scale throughout. */
const FLAT_BC_CAMERA: ChapterCamera = {
  center: [-125.5, 54.0],
  zoom: 5,
  pitch: 0,
  bearing: 0,
};

/**
 * The CTA's `/map` destination — the old-growth pocket the reader lands on
 * when they click "Explore the Map" (CtaSection builds the hash from this).
 *
 * Finalized by eyeball (Phase 1b) against the built binary tiles: Vancouver
 * Island's west coast (Clayoquot Sound / Strathcona), where old-growth survivors
 * read as green amid a field of red clearcuts. Iconic, recognizable, and the
 * starkest "what's left" of the candidate pockets. Deuteranopia-checked (the
 * green/red luminance gap widens to ~4.5:1 under simulation).
 *
 * The story itself no longer zooms here: the ending dolly was DOCKED 2026-08-21
 * (git tags dock/dolly-live-scrub, dock/dolly-phase2-video; ROADMAP Parking Lot
 * has the restore recipe). The zoom is /map's job, one click later.
 */
export const STORY_END_CAMERA: ChapterCamera = {
  center: [-125.86, 49.38],
  zoom: 8,
  pitch: 0,
  bearing: 0,
};

/** The story frames are painted in coarse cells, so the red overstates area. */
const RED_CAPTION =
  "At this scale each red square marks ground a cutblock touches, so the red covers more than the area logged.";

const CITATION =
  "Price, Holt & Daust, BC's Old Growth Forest: A Last Stand for Biodiversity, April 2020";

export const CHAPTERS: Chapter[] = [
  {
    id: "overview",
    heading: "Start with the forest.",
    body: "The green is forest of every age in the Province's inventory, including land that has been logged.",
    camera: FLAT_BC_CAMERA,
    layers: [{ id: "forest-age", opacity: 0.6 }],
    scrollHeight: 150,
  },
  {
    id: "logging-timeline",
    heading: "The logging on record, 1950 to 2025.",
    body: "The Province's cutblock record shows 5.7 million hectares logged since 1950. The record is thin before 1990, so the early decades look quieter here than they were.",
    redCaption: RED_CAPTION,
    camera: FLAT_BC_CAMERA,
    layers: [{ id: "forest-age", opacity: 0.4 }],
    timelineScrub: { start: 1950, end: 2025 },
    scrubTable: "cutblocks",
    // Pure cumulative compressed 1950-1980 to ~0.1% of scroll (the counter
    // teleported) and piled the rest on the 2000s. Blend 40% toward linear so
    // the early decades read and the long tail trims.
    scrubBlend: 0.4,
    overlays: [{ source: "cutblocks", mode: "scrubbed", opacity: 0.85 }],
    scrollHeight: 600,
  },
  {
    // Amber wildfire accumulates over the persisted red. Flat camera (no tilt).
    id: "fire",
    heading: "And then it burned.",
    body: "British Columbia has always burned, but the largest fire seasons on record are all recent.",
    bodyLink: { words: "largest fire seasons on record", href: WILDFIRE_SEASONS_URL },
    redCaption: RED_CAPTION,
    camera: FLAT_BC_CAMERA,
    layers: [{ id: "forest-age", opacity: 0.3 }],
    // LINEAR scrub (no scrubTable): the counter advances one year per equal
    // scroll. Fire is a few huge discrete events (1958, 2017, 2023); the
    // cumulative-area nonlinear pacing made the counter lurch (linger on big
    // years, skip empty ones). Linear keeps it steady; the recent bloom still
    // lands hard at the end because those seasons are simply enormous.
    //
    // HOLD until 22%: enter on the full red province with "And then it burned."
    // showing and NO orange + NO counter, so the line lands first. Then the
    // amber begins (fades in 22-30%, synchronized with the counter starting).
    timelineScrub: { start: 1917, end: 2025 },
    scrubStart: 0.22,
    counterLabel: "wildfires",
    overlays: [
      { source: "cutblocks", mode: "static", staticYear: 2025, opacity: 0.75 },
      { source: "fire", mode: "scrubbed", opacity: 0.85, fadeIn: [0.22, 0.3] },
    ],
    scrollHeight: 300,
  },
  {
    // The FINAL chapter: the page holds flat at province scale on the 2025
    // cutblock frame and proceeds to the CTA, whose "Explore the Map" link
    // carries the reader to STORY_END_CAMERA on /map. No closing reveal
    // (revealBinary) until it is redrawn.
    id: "ending",
    heading: "35,000 hectares.",
    subheading: "That's the old forest left on BC's most productive sites, where the very biggest trees grow, and it is less than 0.1% of the province's forest.",
    body: "What you just watched is the Province's own record of cutblocks and fire. The map lets you check any corner of it.",
    addendum: "The green on screen is forest of every age, and the 35,000 hectares are a small part of it.",
    citation: CITATION,
    citationLink: { words: CITATION, href: PRICE_HOLT_DAUST_URL },
    redCaption: RED_CAPTION,
    camera: FLAT_BC_CAMERA,
    layers: [{ id: "forest-age", opacity: 0.25 }],
    // cutblocks stays at 0.75 through the whole chapter so the record is on
    // screen while the panel text lands; fire is off.
    overlays: [
      { source: "cutblocks", mode: "static", staticYear: 2025, opacity: 0.75 },
      { source: "fire", mode: "static", staticYear: 2025, opacity: 0 },
    ],
    scrollHeight: 300,
  },
];
