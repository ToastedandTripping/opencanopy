/**
 * Public URLs that more than one surface prints, single-sourced so the
 * landing footer and the PDF report cannot drift apart.
 *
 * opencanopy.ca has no methodology route; the methodology is METHODOLOGY.md
 * in the public repository.
 */

/** The published methodology, as a full https URL (for href). */
export const METHODOLOGY_URL =
  "https://github.com/ToastedandTripping/opencanopy/blob/main/METHODOLOGY.md";

/**
 * The attribution the Province's open licence requires, word for word. The dash is part
 * of the licence's name.
 */
export const DATA_LICENCE_PREFIX = "Contains information licensed under the";
export const DATA_LICENCE_NAME = "Open Government Licence \u2013 British Columbia";
export const DATA_LICENCE_URL =
  "https://www2.gov.bc.ca/gov/content/data/policy-standards/data-policies/open-data/open-government-licence-bc";

/** The attribution as HTML, for the map's credit line and the printed report. */
export const DATA_LICENCE_HTML = `${DATA_LICENCE_PREFIX} <a href="${DATA_LICENCE_URL}" target="_blank" rel="noopener noreferrer">${DATA_LICENCE_NAME}</a>.`;

/** The same URL without the scheme, for print (a PDF reader cannot rely on a link). */
export const METHODOLOGY_URL_DISPLAY = METHODOLOGY_URL.replace(/^https:\/\//, "");

/** A phrase inside a line of copy that links to the outside source it rests on. */
export interface SourceLink {
  words: string;
  href: string;
}

/** Price, Holt & Daust, "BC's Old Growth Forest: A Last Stand for Biodiversity", April 2020. */
export const PRICE_HOLT_DAUST_URL =
  "https://ancientforestalliance.org/wp-content/uploads/2014/10/bcs-old-growth-forest-report-web.pdf";

/** BC Wildfire Service season summaries. */
export const WILDFIRE_SEASONS_URL =
  "https://www2.gov.bc.ca/gov/content/safety/wildfire-status/about-bcws/wildfire-history/wildfire-season-summary";

/** Statistics Canada, table 15.6: land and freshwater area by province. */
export const PROVINCE_AREA_URL =
  "https://www150.statcan.gc.ca/n1/pub/11-402-x/2012000/chap/geo/tbl/tbl06-eng.htm";

export const CARMANAH_WALBRAN_PARK_URL = "https://bcparks.ca/carmanah-walbran-park/";

export const STEIN_VALLEY_PARK_URL =
  "https://bcparks.ca/stein-valley-nlakapamux-heritage-park/";
