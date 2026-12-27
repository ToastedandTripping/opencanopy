/**
 * Curated hot spots for OpenCanopy.
 *
 * These are notable locations in BC that serve as entry points
 * for users exploring old-growth forests and conservation areas.
 * Each hot spot defines which layers to enable for the best view.
 */

import {
  CARMANAH_WALBRAN_PARK_URL,
  PRICE_HOLT_DAUST_URL,
  STEIN_VALLEY_PARK_URL,
  type SourceLink,
} from "@/lib/site-links";

export interface HotSpot {
  id: string;
  name: string;
  description: string;
  /** A phrase in `description` that links to its source. */
  link?: SourceLink;
  center: [number, number]; // [lng, lat]
  zoom: number;
  layers: string[];
}

export const HOT_SPOTS: HotSpot[] = [
  {
    id: "eldred-valley",
    name: "Eldred Valley",
    description:
      "A valley near Powell River. This view opens on forest age with the stands the inventory puts at 250 years or older.",
    center: [-124.21, 50.16],
    zoom: 12,
    layers: ["forest-age", "old-growth-250"],
  },
  {
    id: "fairy-creek",
    name: "Fairy Creek",
    description:
      "A valley on southern Vancouver Island. This view opens with forest age and the cutblock record side by side.",
    center: [-124.53, 48.67],
    zoom: 12,
    layers: ["forest-age", "cutblocks"],
  },
  {
    id: "inland-temperate-rainforest",
    name: "Inland Temperate Rainforest",
    description:
      "A rainforest far from the sea, in the Columbia Mountains. The 2020 report by Price, Holt & Daust calls it globally unique.",
    link: { words: "Price, Holt & Daust", href: PRICE_HOLT_DAUST_URL },
    center: [-118.2, 51.3],
    zoom: 10,
    layers: ["forest-age", "parks"],
  },
  {
    id: "stein-valley",
    name: "Stein Valley",
    description:
      "Stein Valley Nlaka'pamux Heritage Park protects the entire Stein River watershed. It is co-managed by BC Parks and the Lytton First Nation.",
    link: { words: "BC Parks", href: STEIN_VALLEY_PARK_URL },
    center: [-121.9, 50.35],
    zoom: 11,
    layers: ["forest-age", "parks"],
  },
  {
    id: "carmanah-walbran",
    name: "Carmanah Walbran",
    description:
      "BC Parks describes Sitka spruce here taller than 95 metres, and cedars estimated to be well over 1,000 years old.",
    link: { words: "BC Parks", href: CARMANAH_WALBRAN_PARK_URL },
    center: [-124.68, 48.75],
    zoom: 12,
    layers: ["forest-age", "parks"],
  },
];
