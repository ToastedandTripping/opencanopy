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
