# Scroll cinema for OpenCanopy: design before code

Session canopy-scroll, 2026-11-27. Branch marvin/scroll-story. Nothing here is production code;
the spike lives in `spike/` beside this file and never merges to main.

Lee, 2026-11-27, verbatim: "I'd like to pursue what kind of scroll animation we actually could
make happen. If you were to look up the last boring slideshow and see what's going around, it
seems something that you are actually capable of doing, so perhaps something of a similar nature
but done for the trees would be our best way to communicate this information in a graphically
interesting way. You can look around for the prompt and use the similar structure to get the
sub-agents to develop this."

Provenance gap: "The Last Boring Slide" (https://claude.ai/artifact/Cy2d8Vn63CnzCtonA1LSah) is
someone else's artifact and neither this session nor MARVIN could read it without Lee's yes. The
teardown below is of the genre around it, not of that page. If what grabs Lee there is something
other than frame-scrubbed camera motion (kinetic type, how numbers land), the concepts still hold
but the spike may be testing the wrong thing.

Source notes: `teardown-sources.md` (every fact with its URL), `archaeology.md` (the summer
branches, with paths).

## 1. Teardown: how the trending prompts are shaped

Five sources, two of them real skills with files you can read
(github.com/zubair-trabzada/scroll-cinematic-claude, and Nate Herk's ScrollCraft SKILL.md, which
the Beginners in AI and MindStudio articles both describe).

**The shape they share.** Mental model first ("it is a canvas image-sequence scrub, not Three.js";
"scroll is a timeline, the wheel is a scrubber"), then the deliverables, then an interview that
pins the one belief the visitor should leave with, then a journey of four to seven beats with a
single peak, then a score table (beat, device, why this device), then a fixed asset pipeline with
pinned numbers, then a fixed playback engine that is copied rather than regenerated, then copy cue
windows, then mobile and reduced-motion written as variants from the start, then a Never/Instead
table, then scripted screenshot proof and a report that has to say what was not verified.

**Scene list.** ScrollCraft's is the useful one: beats named by what the reader knows or feels
("Recognition, Tension, Turn, Substance, Range, Commitment"), a rule that a section serving no beat
is cut, at most two scrub acts per page, the peak gets the most scroll room, and nothing adjacent
shares a feeling.

**Frame pipeline.** The GitHub skill: one generated keyframe, two six-second AI clips, ffmpeg cuts
about 180 JPEGs at 1280 to 1600 px, scrubbed on a canvas inside 420 to 600 vh sticky sections.
ScrollCraft uses video instead, encoded for seeking (keyframe every 8 frames at 1080p, every 4 at
720p), because a normal web encode "plays perfectly and scrubs like mud". The only measured
weights: 120 WebP frames at q85 came to 6.4 MB against 14 MB as JPEG, and mobile Lighthouse fell
to 78 (mejba.me).

**Choreography.** Progress is clamped and mapped to `floor(p * (n - 1))`, drawn cover-fit at
DPR at most 2, smoothed (lerp 0.085 to 0.18 per frame, small deadband), with the clip mapped over
the stage's whole visible life so the first and last frames do not freeze while it pins and
unpins. Copy is real HTML on cue windows (in, peak, out) with an easing that holds each line still
at its centre long enough to read. Pacing rule of thumb: pinned height about 100 vh per 30 frames.

**Fallbacks.** Mostly absent, which is the main lesson. Three of five have no reduced-motion path,
the GitHub skill preloads every section eagerly with no budget, and ScrollCraft's own notes record
an iPhone showing a frozen frame while headless Chrome passed four rounds. The good practice that
exists: skip the heavy fetch under reduced motion and show final values, half the frames below a
breakpoint, real text for screen readers, lvh/svh units so the mobile URL bar does not jolt the
stage, and a real-phone check because simulated phones lie.

**What the genre gets wrong, and why it matters more for us.** Its frames are invented: an AI
clip of a product rotating has no obligation to anything. Ours would be evidence. The genre has
no idea of a frame being true, so everything that makes it work for OpenCanopy has to be added:
every frame computed from the shipped data by a script someone can rerun, every number on screen
read from the same file the frame was drawn from, and the frames captured only after the map has
finished painting them.

## 1b. Our prompt structure for sub-agents working on forest data

The genre's skeleton, kept where it earns its place, with four sections it never needed: the
data contract, the honesty gate, the rulings, and the paint gate. Every brief in this program
(composition, frame pipeline, player, review) is cut from this template; a worker gets only the
sections its job touches, in this order, critical constraints first and last.

```
0. ROLE AND MENTAL MODEL (two lines)
   "You are building one act of a scroll-scrubbed film. The reader's scroll moves a playhead
    through frames that were rendered in advance from BC government data. Nothing is drawn
    live except text and numbers."  Name what it is NOT: not a live map, not an AI video.

1. THE ONE BELIEF + THE ONE ACTION
   What the reader should believe at the end (in Lee's words where they exist), and the one
   thing they should do (open /map at this place).

2. DATA CONTRACT  (what each frame is allowed to show)
   - Sources by path: the extract, the script, the commit it was built from.
   - Definitions by ruling: "logged" = ..., "old growth" = VRI PROJ_AGE_1 >= 250, cap 2,000 ha
     on max(recorded, drawn), undated blocks not drawn (DECISIONS 2026-10-02 ruling B).
   - Scale rule: province scale draws area-true dots (DECISIONS 2026-10-09); valley scale
     draws the real polygons.
   - Every number on screen is read at runtime from the series file the frames came from.
     No number is typed into copy or a prompt.

3. BEATS  (4-6, each a shift in what the reader knows)
   | beat | scroll span (vh) | frames | camera | year range | copy cue (in, peak, out) |
   One peak, given the most span. A beat with no change in knowledge is cut.

4. LOOK  (from the Canopy palette ruling, 2026-10-11, tokens by hex, verbatim)
   Old growth and logging are the only loud colours. Page background hex = frame background
   hex, written into the render style, so there is no seam.

5. FRAME PIPELINE  (fixed numbers, not choices)
   Renderer, viewport, DPR, frame count per beat, capture gate, encoder and quality, file
   naming, output paths. The CAPTURE GATE is a contract: a frame is written only after the
   map reports idle and all tiles loaded, and the capture log records how long each waited.

6. PLAYER  (fixed engine, copied, not regenerated)
   Sticky stage in svh, progress -> index, lerp, DPR cap, loading ladder (poster, every 8th
   frame, then fill), nearest-loaded-frame fallback, reduced-motion variant (stills at each
   beat with final values), low-end variant (half frames, smaller size).

7. BUDGET
   Bytes before first interaction (under 2 MB, DECISIONS 2026-10-23), total bytes, frame count,
   time to first frame on Chrome's faster 4G profile.

8. NEVER | INSTEAD
   | invent or round up a number            | read it from the series file, floor it     |
   | paint a polygon wherever it touches    | area-true at that scale                    |
   | draw a year the record does not date   | say on screen where the dated record starts|
   | capture a frame before tiles paint     | wait on the capture gate, log the wait     |
   | bake text into frames                  | real HTML text on cue windows              |
   | an em dash, a scroll arrow, "01 / 06"  | nothing; the first frame invites the scroll|
   | characterise a proponent               | name it neutrally or not at all            |

9. PROOF  (what you hand back)
   Contact sheet of every Nth frame at full size, the capture log, the series file and the
   script that made it, byte counts, and a section "NOT verified" (real phone, iOS, slow GPU).
   Write the output file first and append as you go.
```

The genre's interview step is replaced by the rulings: Lee has already answered most of its eight
questions in DECISIONS, and a worker that re-asks them is wasting his time.

## 4. The rulings this touches, and the amendment I'd ask Lee for

Read in full at origin/main 45c2109 (decisions-check: 29 entries, no shrink, ref fetched
2026-11-11).

**The one it contradicts.** *The landing intro is a beat-paced film that starts on the first
scroll and hands over to the live map in place* (2026-10-08, Lee): "Each beat plays on its own
and a scroll or swipe advances it; scrolling never drives the camera, because the 2026-06 live
scroll-zoom showed a reader-driven camera outruns tile loads."

The reason given is about tile loads. A pre-rendered frame has no tiles to load: every frame was
captured after the map reported idle with all tiles painted, and the capture log proves it frame
by frame. So the reason does not reach a scrubbed sequence, but the letter does ("scrolling
never drives the camera"), and so this is an amendment, not a reading.

Proposed amendment wording, for Lee's yes or no:

> **Amended, Lee, {date}:** Scrolling may drive a camera only through frames rendered in advance,
> each captured after the map reported every tile painted, with the capture log kept beside the
> frames. A live camera is still never driven by scroll, for the reason above. Numbers on screen
> are read from the same series file the frames were drawn from. The hand-over to the live map
> happens on the last frame, in place, as before.

**The ones it has to live inside, unchanged.**

- *The landing page ends on the province-wide red reveal...* (2026-08-21, amended 2026-10-07):
  "an in-story zoom comes back only by a deliberate decision to un-dock it, never by drift", and
  "Any new ending is judged against rendered output, not memory". A valley descent is an in-story
  camera move. It is not the docked dolly (new mechanism, new place, new data), but it is the
  kind of thing the dock guards, so it is named here as a deliberate decision for Lee, and the
  spike is rendered output for him to judge on his phone.
- *The beta opens on the intro film, not the scroll story* (2026-10-23). Nothing here changes
  what opens the beta. Where this lands is a separate question for Lee (section 5).
- *A public number must be reproducible from the shipped data; when in doubt, understate*
  (2026-09-02). The valley's hectares come from `scripts/valley_series.py` over the extracts it
  names, floored to the nearest 100 on screen. Before anything ships, the series gets a pinned
  test like `hero-figure.test.ts`.
- *Logged hectares means dated 1950-2025 FTEN cutblocks under the 2,000 ha cap...* with its
  2026-10-08 amendment ("Logged area becomes a merge of both records with no stand counted twice,
  built and reconciled before any public number changes") and ruling B ("undated cutblocks leave
  the story picture as well as the count"). The spike's valley figure is the union of inventory-
  dated and FTEN-dated stands, which is that merge done for one valley, not the reconciled
  province-wide merge. It is labelled as a spike figure and does not ship until the merge does.
  Undated blocks are not drawn.
- *At province scale, logging and fire are drawn as area-true dots...* (2026-10-09). Concept B
  uses the dots. Concept A is valley scale, past zoom 8, where the same ruling hands over to the
  real shapes, so it draws the real polygons, rasterised by the GPU at the frame's own scale.
- *The map and the intro film share the Canopy palette* (2026-10-11). Tokens used verbatim.
- *The GFW decode-shader endgame stays behind the pre-committed Phase-3 gate* (2026-07-03).
  Untouched: no shader, no year-encoded raster on the client.
- *The beta speed bar* and the film's "under 2 MB before interaction" (2026-10-23). The player's
  loading ladder is built to that bar and measured, not assumed.
- *The agent sandbox cannot render the map...* (2026-07-17, amended 2026-10-07: a worktree still
  cannot render R2 tiles on localhost). The spike does not use R2 at all: elevation, water and
  forest are served from a same-origin cache of open data, so it renders in the sandbox, and
  Lee's phone check is still the judge.

**Charter tripwire, named rather than tripped.** "Built-for-the-builder: is the current relay a
rendering or pipeline experiment (shader endgame, dolly video) pulled forward ahead of its gate
with no public-facing defect it fixes?" This is a rendering experiment, started by Lee's ask of
2026-11-27, design and spike only, with no production code. The beta order in
`beta-resequence.md` (G1: OPS, M1a, S0a) is not displaced by it unless Lee says so.

## 2. Three concepts for "trees through time"

Full composition, beat tables, camera keyframes and copy: `composition.md` (Saul). What follows
is the decision view: what each one is, what is baked versus live, how the numbers stay honest,
what a phone pays, and how it hands over to /map.

One rule from Saul carries all three and is the thing the genre has no version of: **time is
linear on the scrubber, the camera is eased under it.** Every year gets the same scroll distance,
so scrubbing backward un-cuts the valley at the rate it was cut. The reverse scrub becomes a
sentence instead of a glitch.

## 2.0 The fact spine comes first

Lee, 2026-11-27 (relayed by MARVIN), on "The Last Boring Slide": "What grabs me about the last
slide is the captivating way of telling a story through data that is both visually impressive
and well researched." So the frames are the vehicle and the facts are the point: each beat lands
one sourced number, and the picture on screen at that moment is the evidence for it.

**Concept A, the Nahmint.** Every value below is in `spike/data/facts.json`, written by
`scripts/fact_spine.py` from `series.json`, which `scripts/valley_series.py` builds from the same
polygons the frames are drawn from. The two headline figures were measured a second way (10 m
raster count, `scripts/crosscheck_raster.py`) and agree with the polygon union within 0.05%
(`spike/data/crosscheck.json`). On screen everything is floored.

| beat | fact on screen | value | derivation | source |
|---|---|---|---|---|
| 1 The place | the watershed's size | 19,200 ha | Freshwater Atlas named watershed 9065, area in BC Albers (FWA's own AREA_HA 19,212.24) | catalogue.data.gov.bc.ca/dataset/freshwater-atlas-named-watersheds |
| 2 Regrowth | younger forest with no harvest date, appearing from 1948 | 3,100 ha (16%) | VRI stands under 80 years, no HARVEST_DATE, inside the watershed; origin = 2025 minus PROJ_AGE_1 (the composite is the 2024 vintage, so an origin may read a year late) | VRI 2024 composite, pipeline download (`scripts/pipeline/download.sh`) |
| 3 The record starts | the first dated cut inside the watershed | 1987 | earliest year in either record inside the line | VRI HARVEST_DATE; FTEN DISTURBANCE_START_DATE |
| 4 The cut | the busiest year | 1990, 340 ha | largest one-year rise in the logged union | as above |
| 5 Two records | logged ground that appears in both records | 33% | union inside the line: inventory only 1,900 ha, FTEN only 400 ha, both 1,200 ha | VRI; WHSE_FOREST_TENURE.FTEN_CUT_BLOCK_POLY_SVW, catalogue.data.gov.bc.ca/dataset/forest-tenure-cutblock-polygons-fta-4-0 |
| 6 What is left | inventory old growth that already carries a dated cutblock; what remains | 200 ha; 4,500 ha (23%) | VRI 250+ with no harvest date, minus any dated cutblock | VRI; FTEN |
| 7 The map | logged on the record since 1987 | 3,500 ha (18%) | union of both dated records, cap 2,000 ha on max(recorded, drawn), no stand twice | VRI; FTEN |

Beat 5 is the research the genre never does: the province's two records of logging, read
against each other in one valley, overlap on a third of the ground. It is also the honest reason
the film's red is a floor, not a total. Beat 2 is the other half of that honesty: 3,100 ha of
young forest grew back after something no record dates, and the film draws it pale, never red,
and counts it nowhere.

**Facts held back, and why.** The decade split (the 1990s took 1,410 ha) is in facts.json but not
on screen, because one number per beat is the rule. The Nahmint's reputation for big trees is not
used: no dataset in the contract measures single trees, and a figure from a news story is not
reproducible from the shipped data.

**For B and C (and the page they would share).**
- 5.7 million ha logged across BC since 1950: the shipped hero figure, MEASURE's dissolved union,
  `research/measure-2026-11/crosscheck.json` (5,731,775 ha, two methods within 0.001 ha).
- About 10.1 million ha since 1900 on the interim splice (inventory to 1999, FTEN from 2000):
  allowed only labelled and only in a spike (DECISIONS 2026-10-08), `src/data/intro/splice.json`
  on `spike/intro-animation`. Must not appear beside the 5.7 million until the merge reconciles
  them.
- Fire burned 9.25 million ha in 2017-2025, 6.25 times the 1.48 million ha FTEN dates as logged in
  the same years (`splice.json`, fire block). A strong B beat, but fire is drawn ash and Saul cut
  it from the belief; it belongs on /map's timeline or a separate act.
- 35,000 ha of large old-growth trees, 0.3% of the province's forest: the shipped ending's figure,
  cited to Price, Holt and Daust (2020) in `src/data/chapters.ts`. An outside figure, shown only
  as cited with its source link (beta bar (b), DECISIONS 2026-10-23).
- Big Lonely Doug's height: not shown until the LiDAR measure (67.8 m) and the registry (66.0 m)
  are reconciled (handoff, 2026-11-02).

### A. The Valley (spiked)

One real watershed, seen obliquely from its mouth, while the clock runs. The camera descends and
swings a quarter turn as the years pass, and settles straight down on exactly the camera /map
uses, so the last frame already is the map.

- **Place.** The Nahmint River watershed, above Alberni Inlet on Vancouver Island, 19,212 ha (BC
  Freshwater Atlas named watershed 9065). Chosen by score from every 0.30 x 0.18 degree window on
  southwest Vancouver Island (`scripts/valley_scan.py`): the most balanced mix of dated logging
  and standing 250+ year forest, across the most decades.
- **Beats (re-timed to the Nahmint's record).** 1 The place, no clock (frames 0-17). 2 Regrowth
  before the record, 1945-1986: younger forest appears grey in the year it started growing, with
  the honesty line that the record dates no cutting here before 1987 (frames 18-67). 3 The cut,
  1987-2010, the peak, red arrives in its year while the camera swings (68-96). 4 What is left,
  2010-2025, the old-growth figure appears, "today" in its label (97-116). 5 The map, held,
  hand-over (117-134).
- **Baked into frames:** terrain, water, the forest classes as /map's classify() draws them, each
  dated cut in its year. **Live in HTML:** the year, the two figures, five sentences, the link.
- **Numbers.** Read from `spike/data/series.json`, made by `scripts/valley_series.py` from the
  same polygons the frames are drawn from. Logged = union of inventory-dated and FTEN-dated stands
  inside the watershed (cap 2,000 ha on max(recorded, drawn); undated not drawn); old growth =
  inventory 250+ minus any dated logging. Floored to 100 on screen.
- **Phone.** 135 frames at 720 x 1280 WebP; low tier 68 frames at 540 x 960; reduced motion gets
  five stills and final values; under 2 MB before first scroll by a loading ladder (frame 0, then
  every 8th, then the rest as the reader nears the act). Measured weights are in section 3.
- **Hand-over.** Last three frames identical at zoom 9.0, centre (-125.0933, 49.1514), pitch and
  bearing 0, which is what `buildMapHash` writes. The link opens /map there on forest age. Saul's
  fuller version (the live map built underneath from frame 120, swapped in only once idle) is
  for the production build, not the spike.

### B. The Province Fills In

Top-down BC, pitch 0 throughout (a tilted dot is no longer area-true to the eye). The area-true
dots from the intro spike (`public/raster/intro-dots/*.png` on `spike/intro-animation`, about
50 KB for the whole 1900-2025 record) accumulate at a constant rate while one slow push carries
the camera from the province to the south coast at zoom 8, where the 2026-10-09 ruling already
hands over to /map's vector cutblocks.

- **Baked versus live.** Honest finding: B barely needs pre-rendering. The dots decode on the CPU
  in milliseconds and the camera only zooms, so the frames can be drawn live on a canvas from
  50 KB plus a land base. Pre-rendering only helps the last stretch (zoom 6-8 with hillshade). It
  is the cheapest of the three by an order of magnitude.
- **Numbers.** The interim splice (inventory to 1999, FTEN from 2000) the 2026-10-08 amendment
  allows for the intro spike, labelled, until the province-wide merge exists. The dots sum to it
  within 1.25% since 2001 (the intro spike's measurement).
- **Phone.** Under 300 KB total; no low tier needed; reduced motion shows 1950, 1990, 2025.
- **Where it sits.** It answers "the province, and how much", not "this place, and when". Saul's
  reading, which I share: the wider shot of the same story, either as the act above A (province,
  then valley) or the fallback if A's oblique frames do not hold up on the phone.

### C. One Tree's Clock

A LiDAR point-cloud orbit of Big Lonely Doug (real LidarBC returns, already rendered on
`spike/one-tree-one-clock`), scrubbed, rising to straight down over the block he was left
standing in, which is red in its tenure year. A seven-frame dissolve at the same place and scale
hands to A's engine, which lifts straight up while the Gordon River valley's clock runs.

- **Baked:** the orbit (point renderer) and the valley (MapLibre). **Live:** as A, plus his LiDAR
  height in the prologue.
- **Numbers.** As A for the valley. The tree's height comes from the LiDAR measure file; the
  open discrepancy from the November spike (67.8 m measured against 66.0 m in the registry) has to
  be settled before any height is shown. No age is shown: no dataset in the contract ages one stem.
- **Phone.** The heaviest: the orbit is dense detail on black (the November clip was 7.4 MB as
  video). Needs the orbit cut to about 45 frames to stay near A's weight.
- **Why not first.** It has the only jump in time (the orbit is "today", the clock then starts at
  the record's first year), and it depends on two renderers meeting without a visible seam. It is
  the most affecting of the three if it works, and the riskiest.

### Recommendation

A, spiked now. If Lee likes it on the phone, the strongest landing is B then A in one page: the
province fills in, the camera finds one valley, the valley's own clock runs, the map takes over.
C is the version to try once A's engine is proven, because it reuses it.

## 3. The spike: real frames from real data, scrubbed on scroll

**Open on the phone:** https://claude.ai/artifact/EVgSMbn2jVNPCPREwjj2h8 (private to Lee's account;
published 2026-11-27 after Jen's review, version 5 of the frames).

Everything under `spike/`. Pipeline, in order, each step a script someone can rerun:

1. `scripts/extract_bbox.py` pulls southwest Vancouver Island out of the May 2026 checkpoint
   (VRI 130,905 polygons, FTEN 6,465 blocks).
2. `scripts/valley_scan.py` scores windows; the Nahmint wins.
3. `scripts/valley_series.py` builds the drawn polygons and the hectare series in one pass;
   `scripts/crosscheck_raster.py` re-measures by 10 m raster (within 0.05%);
   `scripts/fact_spine.py` writes `facts.json`.
4. `scripts/make_frames.py` turns Saul's keyframes into 135 cameras and years;
   `scripts/make_mask.py` builds the light: the watershed lit, its neighbours dimmed to 70%, and
   nothing at all past the data ellipse, all fading out over frames 113 to 119 so the last frames
   are /map's picture.
5. `spike/serve.mjs` serves everything same-origin (open elevation and OSM water cached locally,
   no R2), `spike/capture.mjs` drives headless MapLibre and writes a frame only after the map
   reports idle with every tile loaded, `encode.sh` makes the WebP tiers, `stage.sh` and
   `make_artifact.py` build the player.

**Measured** (capture log and player verification, 2026-11-27):
- 135 frames, 0 retries, 0 map errors, mean wait 2.5 s per frame on SwiftShader (no GPU reachable
  headless on this machine; fine for pre-rendering, since frames are captured after paint).
- Hi tier 6.36 MB (mean 49 KB per frame), lo tier 68 frames 1.85 MB.
- **1.81 MB before the first scroll** on the hi tier at 390 x 844, DPR 2.625 (page 59 KB, fonts
  74 KB, 34 frames 1.68 MB), under the film's 2 MB bar; reduced motion 0.53 MB in total.
- End link: `https://opencanopy.ca/map#lat=49.1514&lng=-125.0933&z=9.0&layers=forest-age`.
- No red before 1987 inside the watershed: 0 of 1,969 pre-1987 polygons touch it (shapely).

**Problems found on the way, and what they taught.**
- At the genre's opening framing the camera saw about 500 km up-island, past the data, and drew
  that land as forest with no logging and no old growth. A frame can lie by omission. Fix: nothing
  is drawn past the data, and the watershed the figures count is lit so the reader knows what the
  numbers are about.
- MapLibre 5.21 switches terrain fog off below pitch 60 and only saturates it at the far plane.
  The spike patches its own vendored copy (two lines) so the far field dissolves into the page.
  A production build needs a supported way to do this, or a different far-field treatment.
- The seam into /map lines up by eye at the same camera, but /map still draws the old palette,
  so in production the hand-over is a recolour until the Canopy tile rebuild ships.

**Review.** Jen (2026-11-27, `review-jen.md`) failed version 4 with seven FAILs and eight
CONCERNs. All seven FAILs are applied in version 5: the honesty sentence no longer sits over red
that looks counted (hard dim at the watershed line, line kept visible to the last frame), the
young-forest sentence now runs when that forest is visible (beats 2 and 3 back in Saul's order),
the reveal takes 18 frames instead of 6 with the arc artefact removed, the instrument and the
closing copy hold contrast over the revealed map, the last sentence stays up, and Sources and
method reads as sentences with a source on every entry. CONCERNs C2, C4, C5, C8 and NOTEs N1 to
N4 are applied too. C1, C3, C6 and C7 are for Lee (section 5). Version 5 after the fixes:
1.67 MB before first scroll, 5.5 MB in total.

**Not verified:** the artifact inside the claude.ai viewer, a real phone (Lee's Pixel is the judge), iOS Safari, scroll feel and lerp on a
device, a backward scrub on a device, a hardware GPU render, Literata's tabular figures on
Android, and a pixel diff of frame 134 against live /map.

## 5. What goes to Lee

1. **Does the Nahmint spike move you, on your phone?** Open the artifact link, scroll down
   slowly, then back up. What to look for: does the valley read as a place, do the red cuts read
   as ground rather than paint, does each sentence land with the picture, and does the backward
   scroll read as the valley un-cutting.
2. **The amendment** (section 4): allow a scroll to drive a camera only through frames rendered in
   advance and captured after every tile painted. Reversible; until he says yes, nothing like this
   ships, and the beta order is untouched.
3. **Four things Jen could not settle from a desk** (her C1, C3, C6, C7): whether the
   two-records beat may stay a sentence the picture cannot illustrate, or earn its own red tint
   (a palette amendment); whether ground the inventory gives no age (a straight-edged area north
   of the valley) may keep the land colour once the reveal is done, which reads as standing
   forest; whether the lit valley on a dark field reads as a place or as a stage set; and whether
   the frames look soft beside the type on the Pixel (sharper frames cost about double the bytes).
4. **Where it would live**, only if 1 and 2 are yes: (a) inside the intro film as its last act
   before the hand-over, (b) as the opening of the scroll story below the film, or (c) as a
   standalone valley page, one per watershed, linked from /map. Recommendation: (c) first,
   because it needs no change to the beta's opening, it proves the engine on a page nobody
   depends on, and a valley page is the seed of the charter's watershed report card (goal 2),
   which is due during the beta anyway.

## 6. The reference, read at last (2026-11-27, after Lee's yes via his duplicate)

"The Last Boring Slide" (Lee's copy: https://claude.ai/artifact/KZWMLXyWDDnmRn8Q72N9pL) is not a
scroll site. It is a 13-scene talk about AI progress built live in three.js on one full-window
canvas, advanced by click or key. Each beat has a duration, a hold and a delay and plays on its
own. What makes it dynamic: one physical metaphor per fact (a linear chart that flattens
everything until the scale changes; a boat anchored on a rising sea; one agent becoming thirty
thousand; dominoes each 1.5 times the last; a wall calendar with days sized by progress; a
lantern's pool of light), a different visual world and a different entrance per scene (slam,
tear, fold, portal, daybreak), very little on-screen text in very large type, and a page counter
that runs a Fibonacci sequence up to infinity. Nothing from its code was copied into this repo.

Consequence: its interaction model is the one the 2026-10-08 film ruling already describes ("each
beat plays on its own and a scroll or swipe advances it"), so a film built this way needs no
amendment; the section 4 amendment matters only if Lee still wants scroll-scrubbing.

Proposed next spike, put to Lee and not started: one fact per scene, true to quantity. (1) One
hectare at true scale. (2) 5.7 million: the hectare multiplies to more than Nova Scotia. (3) The
calendar: 1950 to 2025 as 76 tiles sized by each year's logged hectares. (4) The Nahmint frames,
played as a beat. (5) Two records: two sheets sliding together until the 33% overlap glows.
(6) 0.3%: a thousand squares of forest, three stay green (Price, Holt and Daust). (7) The hand-over
to the live map. Recommended first build: scenes 2, 3 and 5.
