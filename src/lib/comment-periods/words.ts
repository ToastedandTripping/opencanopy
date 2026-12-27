/** Every sentence on the comment-period page, in one place. */

export const TITLE = "Logging plans open for comment";
export const PAGE_TITLE = "Logging plans open for comment | OpenCanopy";
export const DESCRIPTION =
  "Logging and road plans in BC that are open for public comment, with the last day to comment on each and a link to the official record.";

export const LOADING = "Getting the Province's list. This can take a few seconds.";
export const STILL_LOADING = "Still waiting for the Province's list. It can take up to a minute.";

/** What follows the number of open plans. */
export const openPlans = (count: number) =>
  count === 1
    ? "logging or road plan in BC is open for comment."
    : "logging and road plans in BC are open for comment.";
export const LAST_CHECKED = "We last checked the Province's list";
export const hoursAgo = (hours: number) => `, ${hours} hours ago`;
export const leftOut = (count: number) =>
  count === 1
    ? "We left out 1 plan because its record had no name or number."
    : `We left out ${count} plans because their records had no name or number.`;

export const EXPLANATION =
  "Plans for new cutblocks and logging roads are posted for public comment, and most people never hear about one until its window has closed. This page is here so you hear in time.";
/** Only when there is a list to speak of. */
export const EXPLANATION_LIST =
  "This page lists the plans open now and sends you to the official record to comment.";

export const SEARCH_LABEL = "Your town";
export const SEARCH_HINT = "Search a town or place in BC";
export const SORTED_BY_DEADLINE =
  "Sorted by the nearest deadline. Enter a town to see the plans closest to it.";
export const sortedByDistance = (town: string) =>
  `Sorted by distance from ${town}, in a straight line to the marker the Province gives each plan. The work itself can be spread over a wide area around it.`;
export const GEOCODER_NOTE =
  "The town you type is sent to MapTiler, the company behind the map's search, to find it. It is not kept by this site.";
export const PLACE_NOT_FOUND =
  "No place by that name was found in BC. Check the spelling or try the nearest larger town.";
export const SEARCH_FAILED = "Search failed. Try again.";

export const TIMBER_SALES =
  "Where a plan is proposed by a Timber Sales Manager, that is BC Timber Sales, the Province's own timber sales agency.";

export const PLAN_NUMBER_PREFIX = "FOM";
export const PROPOSED_BY = "Proposed by";
export const district = (name: string) => `${name} district`;
export const COMMENT_BY = "Comment by";
export const CLOSING_TIME = "11:59 pm,";
export const WITH = "with";
export const daysLeftWords = (days: number) => (days === 1 ? "1 day left" : `${days} days left`);
export const LAST_DAY = "Today is the last day to comment, until 11:59 pm";
export const OFFICIAL_RECORD = "Official record";
export const MAP_LINK = "This area on our map";
export const MAP_LINK_NOTE = "(the plan itself is not drawn there)";

export const DISTANCE_ABOUT = "about";
export const DISTANCE_UNDER = "under";
export const distanceFrom = (town: string) => `from ${town}`;

export const NO_LOCATION = "Location not available here";
export const NO_DEADLINE =
  "The deadline for this plan is not available here, and the official record has it.";

/** `atEnd`: the plans without a deadline are at the end of the list, as they are until a town sorts it. */
export function undatedNotice(count: number, atEnd: boolean): string {
  const one = count === 1;
  const notice = one
    ? "1 plan is listed without a deadline because we could not read it from the Province's record."
    : `${count} plans are listed without a deadline because we could not read it from the Province's record.`;
  if (!atEnd) return notice;
  return `${notice} ${one ? "It is at the end of the list." : "They are at the end of the list."}`;
}

export const UNREACHABLE =
  "We couldn't reach the Province's list just now, so we are not showing one. The plans are still on the Province's own site.";
export const SWITCHED_OFF =
  "We are not showing the list at the moment. Every open plan is on the Province's own site.";
export const PORTAL_LINK = "Open the Forest Operations Map site";
export const NEEDS_JAVASCRIPT =
  "This list needs JavaScript to load. Every open plan is also on the Province's Forest Operations Map site.";

export const ABOUT_DATES =
  "These are the Province's dates, in Pacific time, and they can change. Check the official record before you rely on one, and don't leave your comment to the last evening.";
export const NOT_HERE =
  "Plans whose comment period has ended are not listed, and they may still be logged. An empty area on this list does not mean nothing is planned there.";
export const WHO_WE_ARE =
  "OpenCanopy is not the Province and does not receive your comment. Names appear here as the Province records them.";

export const USEFUL_HEADING = "What makes a comment useful";
export const USEFUL = [
  "A comment does the most when it is specific. Say which block or road you mean, using the name or number on the plan, so nobody has to guess.",
  "Say how you use the place. You might draw water below it, walk a trail through it, hunt there or live beside it, and that is something the plan's author may not know.",
  "Ask for a change that could be made, such as a wider strip left along a creek or a block moved off a trail. Then ask a question, because a question invites a reply.",
  "Write it in your own words. There is no letter to copy here.",
];

export const BACK_LINK = "\u2190 OpenCanopy";
