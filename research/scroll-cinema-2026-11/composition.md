# Composition: the scroll-scrubbed valley film

Saul, 2026-11-27 (written while the file is open; sections fill in order). Companion to
`DESIGN.md` (brief and prompt template), `archaeology.md` (what the summer branches built),
`teardown-sources.md` (the genre, with URLs). Nothing here is code. Numbers that come from the
data are written as slots in braces; the runtime fills them from the series file.

## 0. Ground rules the composition sits on

Read from the tree, 2026-11-27: `src/app/globals.css` sets `--background: #0a0a0c` and
`--color-surface-1: #111114`; `src/app/layout.tsx` loads Literata as `--font-display` and
Public Sans as the body face; `src/lib/story/map-hash.ts` builds the /map hash as
`lat=<4dp>&lng=<4dp>&z=<1dp>&layers=forest-age` and omits pitch and bearing when they are 0;
`src/components/map/CanopyMap.tsx` caps /map at `maxPitch={70}`. The palette tokens are the
2026-10-11 ruling verbatim (DECISIONS.md line 76). Those five facts fix most of what follows.

1. **Frame background = page background = `#0a0a0c`.** Written into the render style as the
   map background and as the fog colour, so the far field of an oblique frame dissolves into the
   page rather than ending at an edge. Water is not in the palette ruling; proposed as
   `--color-surface-1` `#111114`, the quietest thing in the frame, so a lake reads as a hole in the
   forest rather than a feature. To be confirmed on a render (section 6).
2. **Two loud colours, and they are the only two things the film is about.** Red appears only
   when the record dates a cut, green only where the inventory reads 250 years or more today.
   Everything else is the two sage greys at 0.60 over terrain. No hillshade with an invented sun:
   the terrain's relief comes from the oblique camera and the DEM, not from a lighting rig
   (whether MapLibre's default hillshade counts as lighting is an open item, section 6).
3. **Time is linear on the scrubber; the camera is eased.** Every year gets the same scroll
   distance from the first dated year in the series to 2025. The camera path is smoothed between
   keyframes, but the clock is not. A reader who scrolls at a steady speed watches time pass at a
   steady speed. This is the one honesty rule the genre has no equivalent of, and it is the thing
   that makes a backward scrub meaningful: rewinding un-cuts the valley at the same rate it was
   cut.
4. **Type is an instrument, not a caption.** The year and the two figures are the protagonists
   of the HTML layer; the copy is five or six sentences across the whole act. Type never moves with
   the terrain and never parallaxes. It holds position and changes only by opacity and by the
   digits ticking. Where type is coloured, the colour is the data colour: the logged figure in
   `#ff3a26`, the old-growth figure in `#80e691`, nothing else coloured.
5. **No sky.** MapLibre's vertical field of view is about 36.9 degrees, so the horizon enters the
   frame only above roughly pitch 71. Every keyframe stays at or under pitch 62, so the top of an
   oblique frame is far terrain fading into the background, never a horizon line. That dark far
   field is where the year lives.
6. **Portrait first.** Frames are 720 x 1280 (9:16). A Pixel's screen is nearer 20:9, so
   cover-fit crops about 72 px off each side of the frame. Nothing that must be read sits in the
   outer 80 px of either side, and nothing important sits in the top 110 px (status bar and page
   chrome) or the bottom 170 px (browser bar; the stage is sized in `svh`).
7. **Pacing.** The genre's rule, 100 vh of pinned scroll per 30 frames, gives 135 frames about
   450 vh. The same genre says a single scrub act above 3.5 viewport-heights "feels broken". The
   two rules conflict for a 120 to 150 frame act, and the brief asks for 120 to 150 frames, so the
   composition below takes 450 vh and defuses the broken feeling the way a clock does: the year
   ticks every 3.3 vh and the camera never stops, so there is no stretch where the picture is
   still. A 350 vh / 105 frame variant is given in 1.1 as the fallback if a render on the Pixel
   says otherwise.

## 1. Concept A: The Valley

### 1.1 Beats

One act, one continuous timeline, 135 frames over 450 vh of pinned scroll. Beats are regions of
that timeline, not sections: there is no boundary a reader could feel as a cut. Camera columns are
read against the final frame (beat 5), which is the live /map camera: pitch 0, bearing 0, zoom Zf
(the zoom that fits the valley's bbox in 720 x 1280 with a 10 percent margin, rounded to 0.1 so
the hash round-trips), centre Cf (the bbox centre, rounded to 4 dp). "Centre offset" is where the
camera's target sits relative to the frame centre, in frame px, positive y downward. Years tick
at a constant rate from `{first_year}` (first non-zero year in the series file) to 2025 across
frames 18 to 116, so the year ranges below are derived, not chosen; the numbers in the table
assume `{first_year}` = 1900 and move if it does not.

| beat | what the reader learns | span (vh) | frames | camera: offset px, zoom, pitch, bearing | years | copy cue (in, peak, out) |
|---|---|---|---|---|---|---|
| 1 The place | This is one real valley, seen from the sea side, and the green in it is forest the inventory reads as 250 years or older. No red yet, no clock yet. | 60 | 0 to 17 | (0, +120), Zf - 1.5 to Zf - 1.4, 62 to 60, 40 to 40 | none shown | 0.05, 0.40, 0.95 |
| 2 Where the record starts | The clock appears at `{first_year}` and starts to run. The film says on screen that cuts nobody dated are not drawn, so the quiet early years are the record being thin, not the valley being untouched. | 60 | 18 to 35 | (0, +120) to (0, +110), Zf - 1.4 to Zf - 1.2, 60 to 56, 40 to 36 | `{first_year}` to about 1923 | 0.10, 0.50, 1.00 (the honesty line stays up into beat 3) |
| 3 The cut (PEAK) | Red arrives shape by shape, each in its year, and the camera orbits a quarter turn so the cuts are seen on the slopes from two sides and read as ground, not paint. The logged figure climbs beside the year. | 170 | 36 to 86 | (0, +110) to (0, +60), Zf - 1.2 to Zf - 0.5, 56 to 36, 36 to 10 | about 1923 to 1987 | 0.30, 0.55, 0.85 (one line only) |
| 4 What is left | The additions slow, the camera settles toward vertical, and the old-growth figure appears in green beside the red one. The reader sees the remnant against the cut. | 100 | 87 to 116 | (0, +60) to (0, +15), Zf - 0.5 to Zf - 0.1, 36 to 12, 10 to 1 | about 1987 to 2025 | 0.15, 0.50, 0.90 |
| 5 The map | The picture is the live map. The clock is stopped at 2025, the camera is exactly /map's, and the only new thing is the invitation to open it here. | 60 | 117 to 134 | (0, +15) to (0, 0), Zf - 0.1 to Zf, 12 to 0, 1 to 0 | 2025 held | 0.20, 0.60, 1.00 (held open through hand-over) |

Beat 3 carries 38 percent of the scroll and 38 percent of the frames; it is the only beat where
the camera's bearing moves faster than half a degree per frame, and it is where the logged figure
does most of its counting. Beats 1, 2 and 5 are near-still: the camera drifts under a degree of
pitch per frame so that the frames still differ (a frozen picture is what reads as broken), but
the reader's attention is on the type.

**Beats considered and cut**, because they teach nothing the data carries or that the page above
has not already said:
- a title or hero beat (the landing's existing hero does this with a photograph; the film opens
  on the valley, no title card);
- "the roads come first" (forestry roads are not in the data contract for the frames);
- "the cuts green over" (the contract draws a dated cut red from its year on and never recolours
  it, so there is nothing true to show);
- a fire beat (ash is in the palette, but fire is not in the one belief, and a third colour event
  dilutes the two the film is about);
- a "what you can do" beat beyond opening the map (the charter allows advocacy, but the film's one
  action is the map; anything else belongs below the stage as ordinary HTML).

**Copy, as it would read** (slots in braces, filled by the runtime from the series file and the
valley config; every line checked against the Part 1 copy rules):
- Beat 1: "The {valley_name} valley, on the west coast of Vancouver Island. The green is forest the
  inventory puts at 250 years or older."
- Beat 2: "The record of cutting here starts in {first_year}. A cut nobody dated is not drawn, so
  the early years show the record, not the forest."
- Beat 3: "Each red shape is a cut the inventory dates, drawn in the year it happened."
- Beat 4: "What is still green is what has reached 250 years."
- Beat 5: "This is the live map, at the same place. Everything you watched is on it." Then the
  link text: "Open the map here".

The instrument block carries its own words and they are labels, not copy: "logged to {year}" under
the red figure, "250 years or older, today" under the green one, both with the unit "ha". The
"today" in the green label is load-bearing: the old-growth figure is today's inventory and does not
change with the year, which is why it only appears in beat 4, after the clock has run most of the
way, so it cannot be misread as the old growth of 1900.

**Fallback pacing (350 vh, 105 frames)** if the Pixel says 450 vh drags: beats at 45 / 45 / 130 /
80 / 50 vh and 14 / 14 / 39 / 24 / 14 frames; the clock runs across frames 14 to 91 at about 1.6
years per frame. The camera keyframes in 1.2 are in normalized progress, so they do not change.

### 1.2 Camera path (keyframes)

Seven keyframes in normalized progress p (0 to 1 across the 135 frames; frame i sits at
p = i / 134). Zoom is a delta against Zf. Centre offset is in frame px below frame centre
(implemented in the renderer as a top padding of twice that value, so the camera's target lands
there; the live /map has no padding, so the offset must reach 0 at K6). The year column is what the
clock shows at that keyframe under the constant-rate rule with `{first_year}` = 1900.

| key | p | frame | pitch | bearing | zoom delta | offset y | year shown | easing to next key |
|---|---|---|---|---|---|---|---|---|
| K0 | 0.00 | 0 | 62 | 40 | -1.50 | +120 | none (clock hidden) | linear drift |
| K1 | 0.13 | 17 | 60 | 40 | -1.40 | +120 | 1900 (clock appears at frame 18) | ease-in, cubic |
| K2 | 0.26 | 35 | 56 | 36 | -1.20 | +110 | about 1923 | smoothstep |
| K3 | 0.45 | 60 | 46 | 22 | -0.85 | +85 | about 1954 | smoothstep |
| K4 | 0.64 | 86 | 36 | 10 | -0.50 | +60 | about 1987 | smoothstep |
| K5 | 0.87 | 116 | 12 | 1 | -0.10 | +15 | 2025 (clock stops) | ease-out, cubic |
| K6 | 1.00 | 134 | 0 | 0 | 0.00 | 0 | 2025 held | hold; last 3 frames identical |

Rules the path obeys:
- **Every channel is monotonic.** Pitch only falls, bearing only falls, zoom only rises, offset
  only shrinks. A monotonic path reads correctly when scrubbed backward: the camera lifts and
  swings back out as the valley un-cuts. An arc that overshoots and returns would read as a camera
  that changed its mind.
- **The bearing arc lives in the peak.** Of the 40 degrees of bearing, 26 happen between K2 and K4
  (frames 35 to 86), about half a degree per frame; the rest is a slow settle. The reader sees the
  cuts from the sea side first and from the upslope side by 1987, which is the cheapest proof the
  red is on the ground and not on the glass.
- **Pitch and zoom are tied.** As pitch falls the ground visible in frame shrinks, so zoom moves in
  by about 0.027 per degree of pitch between K1 and K5 (1.30 of zoom over 48 degrees). This keeps the valley the same apparent size
  through the descent; the reader feels a camera coming down, not a valley growing.
- **Smoothstep between interior keys** (3t^2 - 2t^3 on each channel independently) so velocity is
  zero at each key; with seven keys this does make the camera breathe faster and slower, which is
  wanted in beats 1, 2 and 5 (settling) and tolerable in 3 and 4 because the clock is what the eye
  is reading. If the renders show the breathing as a lurch, the alternative is one cubic Hermite
  spline through all seven keys with tangents from neighbouring keys (Catmull-Rom), which keeps the
  same positions and removes the stops.
- **Bearing 40 at open** means the camera looks up-valley from over the water, with north to the
  upper left. The exact opening bearing is the valley's: set it so the river's mouth is at the
  bottom of frame and the headwaters toward the upper middle, then let the path carry it to 0. If
  the named valley runs north-south, the opening bearing is nearer 10 and the arc is shorter;
  redistribute the degrees, keep the ratios.
- **The first and last frames are not special.** The stage is mapped over its whole visible life
  (one viewport before the pin and one after, the ScrollCraft fix in `teardown-sources.md`), so
  frame 0 is already on screen while the stage slides in and frame 134 holds while it slides out.
  Frame 0 drifts (K0 to K1 is a 2 degree pitch change over 17 frames) so the picture is alive the
  moment it appears; K6 holds because the hold is the hand-over.

### 1.3 Frame composition, phone portrait

Frame is 720 x 1280. The HTML layer is laid out in CSS px on a 390 wide viewport (Pixel at 2x);
multiply by 1.85 for frame px.

**Horizon.** None, by rule 5 in section 0. In the oblique beats the top 20 to 24 percent of the
frame is far ridges dissolving into `#0a0a0c` through the style's fog. In the final beat the whole
frame is forest seen from above, so a top gradient (below) takes over the job.

**Where the valley sits.** The camera target (centre offset) is 120 px below frame centre at
open, so the valley floor runs from the lower middle (water, if the valley has a mouth or lake, at
about y 900 to 1050) up toward the middle, with the ridges that bound it on either side and the
headwaters near y 450 to 550. The upper fifth is the far field. As the camera descends the offset
shrinks to 0 and the valley centres, so by frame 134 it fills the frame edge to edge the way /map
would show it. The composition is bottom-heavy on purpose: the ground is where the evidence is,
and the dark far field is where the instrument sits.

**Safe zones**, in CSS px on 390 wide (frame px in brackets):
- Side margins: 24 (44). Nothing legible inside the outer 40 (74), because the 20:9 crop
  removes about 36 CSS px each side.
- Instrument block (year and figures): top-left, left 24, top 72 (frame y 133), width up to 220.
  Sits in the far field in beats 1 to 4; the top gradient appears for beat 5.
- Copy block: bottom-left, left 24, bottom 104 (frame y 1088 baseline of the last line), max width
  300, at most two lines. Sits in the near ground under the bottom gradient.
- Link (beat 5 only): under the copy, same left, bottom 72.
- Nothing is centred horizontally. The right two thirds of the frame below the instrument is
  clear for the valley, and the valley's loud colours are what the eye lands on after the year.

**Type over moving terrain.** Two gradients, both CSS on the stage, neither baked into frames, both
driven by the same progress value as the frames so they scrub with it:
- bottom: `linear-gradient(180deg, rgba(10,10,12,0) 0%, rgba(10,10,12,0.62) 100%)` over the
  bottom 240 CSS px, present from frame 0 (the hero above already ends on this gradient, so the
  stage inherits an idiom the page has).
- top: `linear-gradient(180deg, rgba(10,10,12,0.70) 0%, rgba(10,10,12,0) 100%)` over the top
  220 CSS px, opacity 0 until K4 (p 0.64), rising to 1 by K5 (p 0.87), because that is when the far
  field has turned into near ground under the instrument.
No boxes, no blurred panels, no text shadow. If a render shows the year failing contrast against a
pale young-forest slope at K5, the fix is the gradient's stop, not a shadow.

**Type hierarchy at 390 wide** (faces already on the site, nothing new to load):
- Year: Literata 600, 64 px, line-height 1, letter-spacing -0.02em, lining tabular figures,
  `#ededed`. The largest thing on screen other than the valley. Tabular figures are mandatory so the
  digits do not jitter as they tick; if Literata's `tnum` does not hold on the Pixel, the year goes
  in Public Sans 600 at the same size (open item, section 6).
- Figures: Literata 500, 30 px, tabular, in the data colour (`#ff3a26` logged, `#80e691` old
  growth), each with a 12 px Public Sans label beneath in `#94a3b8`, uppercase, tracking 0.08em,
  and the unit "ha" in the label, not beside the number. Stacked under the year with 10 px between
  year and first figure and 14 px between figures. The figures count in whole hectares, floored,
  formatted with thin-space thousands groups, never abbreviated to "k" or "M" (the hero's measure
  rule, DECISIONS 2026-09-02, applies to every public number).
- Copy: Public Sans 400, 17 px, line-height 1.45, `#ededed` at 0.92, ragged right, no
  hyphenation. Two lines at most; a cue that needs three is two cues.
- Link: Public Sans 500, 17 px, `#ededed`, underlined with a 1 px rule in the same colour at
  0.5 opacity. Not green: on this page green is old growth, and the site's `--color-accent`
  `#34d399` sits too close to `#80e691` to be anything but confusing here.
- Ratios: year to copy 3.8x, year to figure 2.1x, figure to label 2.5x. Three weights of
  information read at a glance: when, how much, what it means.

**Colour in type.** Only the two figures carry colour, and only the token of the thing they count.
The year is neutral because time is not a side. Labels and copy are neutral. The link is neutral.
This is the whole of the type palette: one neutral, one muted neutral, and the two loud tokens as
numbers.

### 1.4 Transition grammar

A scrub has no cuts because a cut scrubbed backward is a jump the reader did not ask for. So the
grammar is continuity on every channel, and the only events are things appearing.

- **Frames:** one continuous camera path (1.2), one continuous clock. No frame differs from its
  neighbour by more than about 1 degree of pitch, 0.6 degree of bearing, 0.03 of zoom or 1.3 years
  of clock. Red appears by the year's shapes being drawn, never by a dissolve across frames; the
  renderer draws the frame for year Y with every cut dated Y or earlier, and the next frame adds the
  next year's. There is no per-frame fade of the new shapes, because a fade would be a lie about
  when they were cut; a shape is there in its year or it is not.
- **Clock:** appears at frame 18 by a 6-frame opacity rise (p 0.13 to 0.18 of the act, one line
  of the copy cue overlapping). Never disappears, never fades, stops at 2025. The digits change by
  replacement, not by a rolling odometer; an odometer is a scroll cue in disguise and it also reads
  wrong backward.
- **Figures:** the red figure is at 0 opacity until the first frame with a dated cut and rises
  over 6 frames there; it then counts. The green figure rises over 6 frames at the start of beat 4
  (frame 87). Both hold their final value through beat 5 and through the hand-over.
- **Copy cues** are (in, peak, out) as fractions of the beat. Opacity rises in over (in to peak),
  holds, falls over the last 0.15 before out; position rises 6 CSS px on entry and does nothing on
  exit. Adjacent cues overlap: a new line begins its rise when the old one is at 0.5 opacity on the
  way down, so the bottom-left block is never empty for more than a few vh and never shows two lines
  at full strength. Because cues are mapped to progress, not time, a reader who stops reads a line
  held still; a reader who flies gets the peak frames only, which is enough.
- **Gradients** are part of the frame channel (1.3): the top gradient's opacity is a function of
  p, not of a beat boundary.
- **Beat boundaries do not exist on screen.** No rule, no numeral, no dot, no change of type size.
  A beat is a region of the timeline the authors use to talk about it.
- **Backward test, written as a check for the review pass:** scrub from frame 134 to 0 at a steady
  speed. The camera should lift and swing back out to sea, the green figure should vanish first,
  then the red figure should count down to zero and vanish, then the clock should reach
  `{first_year}` and vanish, and the valley should be whole. If anything on that reverse pass looks
  like an edit (a pop, a slide, a line that appears from nowhere), it is a cut in disguise and goes.

### 1.5 Final frame and hand-over

**The final frame is the map.** Frames 132 to 134 are identical: pitch 0, bearing 0, zoom Zf,
centre Cf, no padding. Zf is rounded to 0.1 and Cf to 4 decimal places before the frame is
rendered, because `buildMapHash` writes `z` at 1 dp and `lat`/`lng` at 4 dp and the live map will
land exactly on the hash; a final frame rendered at an unrounded camera would sit a few pixels off
the map it hands to, and the reader would see the ground shift at the moment the film says "this is
the map". The pitch and bearing of 0 are also what let the existing hash stay as it is (it omits
them when 0).

**What the hand-over does, in order:**
1. From about frame 120 the page begins constructing the live MapLibre map underneath the stage,
   at the hash camera, with the forest-age layer and the Canopy palette, at opacity 0 and with its
   controls hidden. The reader is still scrubbing the last fifteen frames; nothing on screen shows
   this.
2. When the live map reports idle and tiles loaded, and only then, and the reader is at or past
   frame 132, the frame canvas fades out over 300 ms and the live map is what remains. If the map is
   not idle, the frame simply holds; the reader loses nothing because frame 134 and the idle map are
   the same picture. Frame on top, map beneath: the frame is never removed before the map can take
   its place.
3. The instrument block and the copy stay on top through the swap and for as long as the reader
   stays in the stage. The link "Open the map here" goes to `/map#` + `buildMapHash(camera)`, the
   same camera, so a reader who taps gets the same place with /map's own chrome. Scrolling on past
   the stage releases the pin as usual.
4. /map's own controls (layer panel, timeline, zoom) do not appear inside the stage. The film ends
   on a picture, not a UI. They are one tap away.

**Why not fly the live map instead of a frame at the end.** Because the 2026-06 live scroll-zoom
dropped tiles and the 2026-08-21 dock exists for that reason. The frame is the guarantee; the live
map is only ever shown when it already matches the frame.

**Conditions the hand-over depends on** (section 6 carries them as open items): /map at Zf must
draw the same classes in the same tokens as the frames, which the palette ruling says needs the
z4 to 9 area-true tile rebuild and, at Zf (likely 10.5 to 12), the vector forest-age shapes; the
frame's `#0a0a0c` background must be /map's background at that zoom; and the water token must
match. If any of those three differ on a render, the seam will show as a recolour, and a visible
recolour at the hand-over breaks the one belief the film is built to deliver.

### 1.6 Reduced motion and the low-end phone

**Reduced motion** (`prefers-reduced-motion: reduce`, read the way `src/lib/a11y/reduced-motion.ts`
already reads it) gets five stills, not a film, and no sticky stage:
- the stills are frames 0, 35, 60, 116 and 134, the same files the film uses, so there is no extra
  asset and no second render; each is cover-fit in a normal section 100 svh tall, one after the
  other, scrolling as the page scrolls;
- each still carries its beat's copy as static HTML beneath it, in the same type, and the
  instrument block with the values the clock would show at that frame's year: frame 35 shows the
  clock at about 1923 and the red figure to that year; frame 60 about 1954; frame 116 and 134 show
  2025 and both figures; frame 0 shows no clock, as in the film;
- the frame fetch is five files, not 135, so the reduced-motion reader also gets the lightest page;
- the final still is followed by the same link to /map at the same hash; no live map is
  constructed under a still, because a map appearing without a scroll gesture is itself motion.

**Low-end phone** (any of: `navigator.deviceMemory` at or under 4, `hardwareConcurrency` at or
under 4, the Save-Data header, or the first eight frames failing to decode within a budget the
player sets): the film stays a film, cut to what the phone can hold:
- every second frame (68 frames, indices 0, 2, 4 ... 134, with 134 always included so the
  hand-over frame exists), encoded at 540 x 960; the clock still shows every year because the
  clock is HTML and reads the series file, not the frames, so a frame-skip never skips a year;
- playhead smoothing off (lerp 1.0) and the DPR cap at 1, since smoothing a sequence that already
  has half the frames adds latency without adding frames;
- the top and bottom gradients stay; they cost nothing;
- the hand-over is unchanged, except that the live map is constructed only once the reader reaches
  frame 128 rather than 120, to keep the map's tile fetch out of the way of the last frames.

**What both variants keep.** The type, the colours, the five sentences, the two figures, the
honesty line about where the record starts, and the link. What they drop is motion, never
evidence.

## 2. Concept B: The Province Fills In

Top-down throughout. Pitch is 0 in every frame because an area-true dot foreshortened by an oblique
camera is no longer area-true to the eye; the ruling (DECISIONS 2026-10-09) is about what a reader
sees, so the camera has no business tilting it. Bearing is 0 because BC is tall and a portrait frame
likes it that way. The whole motion is one push: zoom rises and the centre slides from the
province's middle to the south coast, so the frame's first picture is the shape of BC and its last
is the coast at zoom 8, where the dots hand over to /map's vector cutblocks.

**Geometry at the opening.** BC's bounds (`-139.5, 48.0, -114.0, 60.5`, from the build scripts)
fit 538 px wide by about 457 px tall in a 720 x 1280 frame at zoom 3.9 (Mercator stretches the
latitude span by about 1.7 at these latitudes, so the province is slightly wider than tall, which is
why it is fit by width). With the camera target 60 px above frame centre (offset -60), BC sits
between y 472 and 928, which leaves the instrument block clear above it (block ends about y 365)
and the copy clear below it (copy starts about y 1020). Nothing in the type ever touches the
province.

**What a dot is on a phone.** At zoom 3.9 a pixel is about 6.2 km across at 54 N, so a 500 ha dot
(about 2.2 km on a side) is a third of a pixel. The intro spike's blue-noise placement is right,
but the frame renderer must draw the dot field supersampled and minify it, so a dot that covers a
third of a pixel becomes a pixel at a third of the red's alpha; area-true survives as ink, and the
province reads as a red stain whose darkness is density. Dots become countable only from about zoom
6.5 (1.5 px and up). That moves the ruling's own sentence, "Each dot is about 500 hectares of logged
forest, placed where the logging was", from the opening to beat 4, where a reader can see a dot
to attach it to. Saying it over a stain would be true and useless.

### 2.1 Beats

135 frames, 450 vh. Clock constant-rate from `{first_year}` to 2025 across frames 15 to 116
(1.24 years per frame with `{first_year}` = 1900). Camera as (centre lon, lat; zoom; offset y px).

| beat | what the reader learns | span (vh) | frames | camera | years | copy cue |
|---|---|---|---|---|---|---|
| 1 The province | The shape of BC with its forest in the quiet tones and the old growth in green, as the inventory reads it today. The reader learns where they are and that green is 250 years or older. | 50 | 0 to 14 | (-126.75, 54.6; 3.90 to 3.92; -60) | none shown | 0.05, 0.40, 0.95 |
| 2 The record is thin | The clock appears and runs. Few dots arrive. The honesty line says these decades show the record, not the forest. | 70 | 15 to 35 | (-126.75, 54.6; 3.92 to 4.00; -60 to -55) | `{first_year}` to about 1926 | 0.10, 0.50, 1.00 |
| 3 The fill (PEAK) | The stain spreads through the interior and down the coast at the same rate the clock runs. The logged figure counts. The push begins: the camera starts toward the coast so the reader feels the film is going somewhere in particular. | 170 | 36 to 86 | (-126.75, 54.6) to (-125.8, 51.2); 4.00 to 5.60; -55 to -25 | about 1926 to 1990 | 0.30, 0.55, 0.85 |
| 4 Toward the coast | Dots resolve into dots. The ruling's sentence lands here. The south coast and Vancouver Island fill the frame; the clock finishes at 2025. | 100 | 87 to 116 | (-125.8, 51.2) to (-125.3, 49.6); 5.60 to 7.40; -25 to 0 | about 1990 to 2025 | 0.15, 0.50, 0.90 |
| 5 Shapes | The dots become the shapes they stand for. Between frames 117 and 128 the dot layer fades out as the vector cutblock layer fades in at the same hectares; frames 129 to 134 are the /map camera at zoom 8.0, held. | 60 | 117 to 134 | (-125.3, 49.6); 7.40 to 8.00; 0 | 2025 held | 0.20, 0.60, 1.00 |

The dot-to-shape dissolve in beat 5 is the one dissolve in any of the three concepts, and it is
allowed because both pictures are the same hectares drawn two ways; it is a change of
representation, not of fact, and the copy says so. Everything else is accumulation.

Cut from B: a fire beat (ash would be the third loud event and fire is not the belief), a
"by company" beat (names belong on /map's accountability view, not in a film), and any pitch.

**Copy:**
- Beat 1: "British Columbia, with its forest as the inventory reads it today. The green is 250
  years or older."
- Beat 2: "The record of cutting starts in {first_year}. A cut nobody dated is not drawn, so the
  early decades show the record, not the forest."
- Beat 3: "Every year adds the cuts the inventory dates to that year, placed where they happened."
- Beat 4: "Each dot is about 500 hectares of logged forest, placed where the logging was."
  (DECISIONS 2026-10-09, verbatim, so it is not reworded here.)
- Beat 5: "From here the dots become the shapes they stand for. This is the live map." Link:
  "Open the map here".

### 2.2 Frame composition

Same instrument and copy zones as A (1.3). The province is the only picture; it sits in the
upper-middle at open and the push carries the coast to the frame's centre by the end. The empty
lower third at open is not wasted: it is what makes a province fit on a phone without the type
touching it, and the dark is the page's own. One figure only in the instrument (logged, red);
the old-growth figure for a whole province is not the belief and it crowds the block. Red at
province scale is a stain, so the figure is what carries the magnitude; it is the largest number on
the page and it is in red.

### 2.3 Transition grammar

As A (1.4), with two differences. Dots are lit in their year at full token alpha and never
brightened for recency; the intro spike's recency alpha was a reading aid for a clock-driven film,
and in a scrub it would make the newest dots look like a different kind of fact. The push is one
monotonic zoom and one monotonic centre slide, eased with the same smoothstep between the five
keyframes above; no bearing, no pitch.

### 2.4 Final frame and hand-over

Frames 129 to 134: zoom 8.0, centre rounded to 4 dp, pitch 0, bearing 0, no offset. Hand-over as
A (1.5). Zoom 8 is the ruling's hand-over zoom, and /map's vector cutblocks already exist at it, so
B's seam depends on fewer things than A's: only the base tiles' palette and the background.

### 2.5 Reduced motion and low-end

Stills at frames 0, 35, 60, 116, 134 with the clock and figure values of those frames (as 1.6).
Low-end: every second frame at 540 x 960; at that width the dots are a stain until zoom 7, which
changes nothing the copy says, because the ruling's sentence is cued at frame 87 onward and dots at
540 wide reach a pixel by about zoom 7.1.

### 2.6 Where B sits

B's belief is "the province, and how much", not "this valley, and when". It is the wider shot of the
same story, and it is weaker on the one belief the brief names because nothing in it is a place a
reader can stand in. It belongs either as a second act above A (province, then valley) or as the
alternative if A's oblique renders do not hold up. It should not be the spike.

## 3. Concept C: One Tree's Clock

Two engines in one act: the LiDAR point renderer from `spike/one-tree-one-clock` (`render.py`,
1080 x 1920, real LidarBC returns) for the tree, then A's MapLibre engine for the valley. The
seam between them is a top-down dissolve at the same place and scale, which is the only way two
different renderers can meet without a cut.

**The colour problem, decided here and flagged in section 6.** LiDAR points carry position and
height, not age. No dataset in the contract dates the tree, so the tree carries no colour: its
points are drawn in `#ededed` at an alpha that falls with height-rank density (crown dense, trunk
sparse), which is the neutral the page already uses for type. The ground inside the FTEN polygon
around it is a dated cut, so those returns are drawn in `#ff3a26` at 0.85. Ground outside the
block is the mature token. The picture is a pale tree standing on red ground, and it is the whole
concept in one frame. Colouring the tree old-growth green would be saying something the inventory
does not say about a single stem.

**The time problem, decided here.** The LiDAR is one date. The orbit is "today" and has no clock.
When the film pulls back into the valley the clock has to start at `{first_year}`, which means the
dissolve from the LiDAR plan (red floor) lands on the map frame for `{first_year}` (no red yet).
That is a jump in time, the only one in the three concepts, and it is made legible by the clock
appearing at that moment and the copy announcing it. It is also the structural reason A is the
spike and not C: A has no jump.

### 3.1 Beats

135 frames, 450 vh. Orbit camera as (azimuth deg, elevation deg above the ground plane, distance m
from the tree's base); map camera as A. Clock runs across frames 63 to 116 (2.3 years per frame
with `{first_year}` = 1900; faster than A, because the rise is the peak and the prologue has taken
the first 62 frames).

| beat | what the reader learns | span (vh) | frames | camera | years | copy cue |
|---|---|---|---|---|---|---|
| 1 A tree | One real tree, measured. The instrument shows its LiDAR height. The orbit is slow and low, the tree fills about 70 percent of frame height, base at y 1060, crown at about y 260. | 80 | 0 to 23 | orbit (0 to 70, 18 to 22, 160 to 170) | none | 0.05, 0.40, 0.90 |
| 2 The ground he stands on | The camera rises and widens; the red floor of the dated block comes into view around the pale tree, with the block's edge visible on at least two sides. The copy gives the block's year from the tenure record. | 80 | 24 to 47 | orbit (70 to 150, 22 to 58, 170 to 320) | none | 0.10, 0.50, 0.95 |
| 3 Straight down | The orbit reaches vertical; the point cloud is now a plan. Frames 56 to 62 dissolve the plan into the map frame at the same place and scale (about zoom 16) for `{first_year}`; the clock appears at frame 60. | 50 | 48 to 62 | orbit (150 to 180, 58 to 90, 320 to 380) then map (Doug; Zf + 4.6; 0; 0; offset 0) | `{first_year}` appears | 0.30, 0.70, 1.00 |
| 4 The valley's clock (PEAK) | The camera lifts straight up over the tree's position while the years run. The block goes red in `{block_year}` with the tree's position at frame centre, and the rest of the valley goes red around it. The logged figure counts. | 180 | 63 to 116 | map (Doug; Zf + 4.6 to Zf; 0; 0; 0) | `{first_year}` to 2025 | 0.25, 0.55, 0.85 |
| 5 The map | Hold at /map's camera centred on the tree's position at Zf. Old-growth figure appears. Hand-over. | 60 | 117 to 134 | map (Doug; Zf; 0; 0; 0) | 2025 held | 0.20, 0.60, 1.00 |

Cut from C: a "how old is Doug" beat (no dataset in the contract ages him; a figure from a press
story is exactly the kind of number this project does not carry), a second orbit after the rise (a
return path reads as indecision), and any oblique map camera (the rise is vertical so that the
tree's position is the fixed point of the whole act).

**Copy:**
- Beat 1: "Big Lonely Doug, a Douglas fir near the Gordon River, as provincial LiDAR recorded him."
  (The height is in the instrument, not the sentence.)
- Beat 2: "The block around him was cut in {block_year}, the year the tenure record gives it. He
  was left standing."
- Beat 3: "Now run the valley's clock from where its record starts."
- Beat 4: "Each red shape is a cut the inventory dates, drawn in the year it happened. His block is
  the one at the centre."
- Beat 5: "This is the live map, at his position. Everything you watched is on it." Link: "Open
  the map here".

### 3.2 Frame composition

Portrait is the tree's format. In beats 1 and 2 the tree stands right of centre (trunk at about
x 420 at frame 0, drifting to x 380 by frame 47 as the orbit widens) so the instrument block
top-left and the copy bottom-left have the left third, and the crown's density sits in the upper
right where nothing else is. The instrument in the prologue carries one figure: the height in metres
from the spike's measure file, neutral `#ededed`, with the label "LiDAR height". At frame 60 the
height figure fades and the clock takes its place; the logged figure arrives with the first red; the
old-growth figure in beat 5. Gradients as A. No ground plane drawn under the points other than the
returns themselves; the page background shows through sparse ground and that is correct, since
the page is the dark the data sits in.

### 3.3 Transition grammar

The orbit is one continuous path with azimuth, elevation and distance all monotonic. The dissolve at
frames 56 to 62 is a seven-frame crossfade between two top-down pictures of the same ground at the
same scale, which is the only dissolve in the act and the only place two renderers meet; the point
cloud's red floor fades as the map's un-cut block fades in, and the clock's appearance in the same
frames tells the reader why the red went. From frame 63 the grammar is A's: monotonic zoom out,
accumulation, no fades on the data.

### 3.4 Final frame and hand-over

As A (1.5), with the centre at the tree's position rounded to 4 dp rather than the bbox centre.
The last three frames identical.

### 3.5 Reduced motion and low-end

Stills at frames 0, 40, 62, 90, 134, with the instrument values of those frames (height for the
first two, then the clock and figures). Low-end: half frames at 540 x 960; the point renderer draws
points at 1.5 px so the tree does not thin to nothing at the smaller size.

## 4. What keeps this out of the genre

The genre, from the teardown: a diorama or product rendered by an AI model, centred copy that
fades in and out, a scroll cue, section counters, a camera that is the whole show, and a reverse
scrub that means nothing. Every one of those has an opposite here, and each opposite comes from the
data or the page, not from a wish to look different.

- **The clock is the protagonist, not the camera.** In the genre the scrubber drives a camera
  around an object. Here the scrubber drives time at a constant rate and the camera follows. A
  reader who scrolls slowly is reading years, which no scroll site in the teardown lets them do.
- **The reverse scrub is a sentence.** Backward, the valley un-cuts at the rate it was cut. The genre
  has nothing to say backward; this does, and the review pass tests it (1.4).
- **Nothing is centred.** Instrument top-left, copy bottom-left, the valley in the right two thirds,
  the far field dark. The genre's centred fade-in paragraph is replaced by an instrument panel and
  five left-set sentences.
- **Two typefaces the site already wears**, at ratios that read as hierarchy (3.8x year to copy),
  rather than a single geometric sans at two sizes.
- **Colour is information, and there are two of them.** A red and a green that each mean one
  thing, on sage greys. No gradient lighting, no glow, no rim light, no colour the data does not
  carry. The genre's dioramas are lit; this is drawn.
- **No scroll cue, no counters, no title card.** The first frame is a valley with no red and a
  sentence that says what the green is; the question it asks is the invitation.
- **Type sits on the page, not in the picture.** The genre bakes type into frames or lets it
  slide with the image. Here type holds still over moving ground, the way an instrument does.
- **The ending is the next page.** The last frame is the /map camera and the live map takes over
  underneath it. The genre ends on a CTA card; this ends by becoming the tool.
- **The frames are evidence.** Every pixel came from a dataset by a script, and the renderer
  waits for tiles before capturing. The genre's frames are invented and owe nothing to anything.
  This is not a visual trait a reader can name, but it is why the composition can be this plain:
  a plain picture that is true does not need a lighting rig.

The ScrollCraft fingerprint gate (differ from prior builds on four of six dimensions) is passed by
construction: world (real terrain, not a diorama), grammar (one scrub act with a clock, not pin and
kinetic type), type (serif instrument), palette (two loud tokens on grey), layout (left-set,
bottom-heavy), ending (hand-over).

Where the risk of looking like the genre still lives: the pinned stage itself, which every one of
these sites has, and the bottom gradient under the copy, which every one has too. The gradient
stays because the hero above already uses it and because the alternative (boxes or shadows) is
worse. The stage is the medium. What is on it is what differs.

## 5. Never | Instead (composition additions)

The brief's table stands (text in frames, scroll cues and counters, numbers in copy, lighting the
data does not carry, em dashes). These are the ones the composition adds.

| never | instead |
|---|---|
| a horizon or sky in any frame | pitch at or under 62, far field fogged to `#0a0a0c` |
| a camera channel that reverses direction | monotonic pitch, bearing, zoom and offset (A, C); monotonic zoom and slide (B) |
| a fade on a dated cut | the cut is drawn in its year or not at all |
| the clock running at different speeds in different beats | one rate from `{first_year}` to 2025 |
| an odometer or rolling-digit year | digits replaced in place, tabular figures |
| a recency glow on new dots | the token at its ruled alpha, every year the same |
| the old-growth figure before the clock has run | it appears in beat 4 with "today" in its label |
| green on anything but 250-plus forest (the link, an accent, a tree) | neutral `#ededed` for everything that is not data |
| an abbreviated hectare figure ("1.2M") | whole hectares, floored, grouped |
| a box, blur panel or text shadow under type | the page's own top and bottom gradients |
| type that moves with the terrain | type that holds and changes by opacity only |
| /map's controls inside the stage | the picture, the instrument, one link |
| a hand-over before the live map is idle | the frame holds until the map matches it |
| an unrounded final camera | zoom to 0.1, centre to 4 dp, matching `buildMapHash` |
| a dissolve between two different facts | one dissolve only, and only between two drawings of the same hectares (B beat 5, C beat 3) |

## 6. Open for the renders

Things this file cannot decide from a desk. Each names what a real frame has to show before the
number above is final.

1. **The valley.** Named in a follow-up. Everything in A that depends on it: Cf, Zf (and so every
   zoom delta's absolute value), the opening bearing (set so the mouth is at the bottom of frame),
   whether the arc is 40 degrees or 10, `{first_year}`, and whether there is water in the frame at all.
2. **Far-field fog.** Whether MapLibre's fog in headless Chrome gives a clean gradient from terrain
   to `#0a0a0c` at pitch 60, or a visible band. Decides whether the year needs the top gradient from
   frame 0 rather than from K4.
3. **Terrain tearing and exaggeration.** Whether draped forest polygons tear or z-fight on steep
   coastal slopes at pitch 56 to 62, and whether exaggeration 1.0 reads as a valley at all on a 720
   wide frame. If 1.0 is flat, the alternative is 1.2 to 1.3 with the exaggeration stated on the
   page, since it is a change to the picture the data does not carry.
4. **Hillshade.** Whether the terrain's default hillshade counts as lighting the data does not
   carry. My position: relief from the DEM is data; a chosen sun azimuth is a choice. If hillshade
   stays, its azimuth is written down beside the palette so it is the same in every frame and on /map.
5. **Red at the opening zoom.** How a median 16 ha cutblock reads at Zf - 1.5 on 720 px: a flake,
   a fleck, or nothing. Decides the opening zoom delta (-1.5 against -1.0) and whether beat 2's
   early cuts are visible at all when they arrive.
6. **Old growth against the greys.** Whether `#80e691` at 0.85 over the mature token under terrain
   reads as the remnant, or whether the two greys at 0.60 need to drop toward the background in the
   frames (a palette change, so it would go back to Lee).
7. **Water.** `#111114` is proposed. A render over a lake or inlet says whether it reads as water
   or as a hole in the data.
8. **Camera breathing.** Whether smoothstep between seven keys reads as a lurch at each key on the
   Pixel at lerp 0.12. Decides smoothstep against Catmull-Rom (1.2).
9. **450 vh.** Whether the clock's ticking defuses the "broken" feeling above 3.5 viewport-heights
   on a real phone. Decides the 450 against the 350 variant (1.1).
10. **The clock's rate against the data.** Constant rate is the rule, but if the series file shows
    the coast's dated cuts almost entirely after 1950, the first fifty years are forty frames of
    nearly nothing. The honest alternative is to start the clock where the series has its first
    year with more than a trivial area, and let the honesty line carry the gap. The series file
    decides; nothing here does.
11. **Tabular figures.** Whether Literata's `tnum` holds in Chrome on Android, or the year has to
    go in Public Sans.
12. **The seam.** Whether /map at Zf draws the same classes in the same tokens on the same
    background as the frames (the palette ruling says the z4 to 9 rebuild is needed; at Zf the
    vector shapes carry it), and whether the live map's centre with no padding lands on the same
    pixel as the frame's centre after the offset decays to 0. One screenshot of frame 134 against
    /map at the hash, differenced, answers both.
13. **B's dot field at 720 wide.** Whether supersampled minification gives a stain that still reads
    as "where", or a smear. If it smears, B's opening zoom goes to 4.3 and the province is cropped
    at the north, which is a composition change worth seeing before deciding.
14. **C's pale tree on red ground.** Whether `#ededed` points read as a tree or as noise at 720
    wide, and whether the red floor needs to be the FTEN polygon's returns only or every return
    under a height threshold inside it. Also whether the seven-frame plan-to-map dissolve reads as
    one place or as a cut.
15. **Bytes.** 135 frames at 720 x 1280 WebP; the pipeline owns the count, but if the per-frame
    size on dark terrain lands above about 60 KB the composition's lever is beats 1 and 5, whose
    cameras move least and which could drop to 12 frames each without a visible change.

Not verified anywhere in this file: a real phone, iOS Safari, a slow GPU, and the look of any
frame, because none has been rendered.
