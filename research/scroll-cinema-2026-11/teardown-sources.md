# Cinematic scroll teardown (started Fri Nov 27 09:29:21 PM UTC 2026)

## 1. zubair-trabzada/scroll-cinematic-claude (Claude Code skill)
Source: https://github.com/zubair-trabzada/scroll-cinematic-claude (README.md, SKILL.md, scripts/*.sh, templates/scroll-cinematic.js, templates/CinematicReveal.tsx, read via gh api 2026-11-27)

### (1) Section structure (SKILL.md headings, verbatim)
```
---
name: scroll-cinematic
description: Build an award-winning "3D scroll" website of ANY kind from ONE prompt ... Use when ... Trigger words: 3D scroll, scroll animation, cinematic hero, fly-through, turntable, ...
---
# Scroll-Cinematic — one-prompt 3D product sites
## What this actually is (read first)
## Prerequisites
### Step 0 — Ensure ffmpeg (run first, always)
## THE PIPELINE — run all of this from the single prompt
### 1. Decide the brief (works for ANY site — no extra questions unless the subject is unclear)
### 2. Generate the hero keyframe (Higgsfield `generate_image`)
### 3. Generate 1–2 cinematic clips (Higgsfield `generate_video`)
### 4. Handle render results
### 5. Slice + compress frames (ffmpeg)
### 6. Build the site from templates/
### 7. Launch on localhost
## Engine rules (already in templates/scroll-cinematic.js)
## Known gotchas
## Files
```
Pattern: mental-model correction first ("The viral '3D scroll' effect is **not** Three.js. It's a **canvas image-sequence scrub**"), then numbered pipeline with tool names/params pinned, then engine invariants, then gotchas. Code lives in templates; the prompt only points at config knobs (`SCRUB_SECTIONS`).
User-facing one prompt (README, verbatim):
```
Use the scroll-cinematic skill to build a 3D scroll website for [WHATEVER IT IS].
Generate a high-end cinematic hero plus two 3D clips with the Higgsfield MCP at 1080p,
slice them into scroll frames, and build a polished, branded multi-section site that
matches its vibe — then launch it on localhost.
```

### (2) Scene list / storyboard format
- Brief = 5 slots: "site type, hero subject, vibe/palette, brand/name (invent one if not given), and 2 hero motions". Default motions table by site type (Product → 360° rotation + explode/pour/reveal; Contractor/real estate → orbit or fly-through + detail reveal; etc.). Fallback: "one hero orbit/fly-through + one reveal/parallax clip."
- Motion prompt patterns verbatim: turntable "smooth seamless full 360-degree rotation, one complete revolution, stays centered"; fly-through "slow continuous forward camera flight through/around the [building/space/scene], smooth dolly, deep parallax"; reveal/explode; abstract.
- Scenes are config entries: `{ section:"#hero", frameCount:179, bg:"#0a0a12", framePath:(i)=>...frame_${String(i).padStart(4,"0")}.jpg }`.
- Copy lines carry progress windows: `{ text, in: 0.0, out: 0.30 }`, `{in:0.34,out:0.64}`, `{in:0.70,out:1.0}` (CinematicReveal.tsx usage comment).

### (3) Frame pipeline
- AI video: Higgsfield `nano_banana_pro` keyframe (16:9, "ultra sharp, photorealistic, 8k") -> `seedance_2_0` clip, `resolution:"1080p"`, `duration:6`, start_image = keyframe id. ~54 credits per 1080p clip; ~$1–2/site; renders 3–8 min; fallback `grok_video_v15` at 720p on moderation failures.
- ffmpeg: fps computed as count/duration; `-q:v 3`; `frame_%04d.jpg`. SKILL says 180 frames (~179 actual); script default 150.
- Compress: SKILL says 1600px wide q88, "<~15MB/section"; script defaults are 1280px q80 (mismatch between doc and script). Format JPEG only, no WebP/AVIF.
- Rule: "Continuous-motion clips only (no hard cuts — ugly when scrubbed backward)."

### (4) Scroll choreography
- Sticky stage: outer `height: 420–600vh`, inner `position:sticky; top:0; height:100vh` (React default `scrollVh = 500`).
- Progress = `clamp(-rect.top / (rect.height - innerH), 0, 1)`; index = `Math.floor(p * (frameCount - 1))`; redraw only when index changes.
- Lenis `{ lerp: 0.085, smoothWheel: true }` (React comment: `lerp: 0.08`); all scrubs updated inside the Lenis rAF loop. No GSAP.
- Text: triangular opacity over [in,out]: `o = 1 - |p - mid|/half`, translateY `(1-o)*30px` (24px in React). Other sections: IntersectionObserver threshold 0.25 adds `.in`; counters ease-out cubic over 1500ms.

### (5) Performance / fallbacks
- Preload every frame with `new Image()` up front; paint frame 0 on first onload.
- Cover-fit drawImage, `getContext("2d",{alpha:false})`, DPR capped at 2.
- Off-screen skip: update returns early if section is more than one viewport away.
- NOT present (checked JS + TSX + SKILL): no reduced-motion handling, no mobile frame halving, no poster/fallback image, no decode()/createImageBitmap, no lazy/progressive preload, no video fallback.
- Gotcha noted: "The headless screenshot tool blanks sticky-canvas sections when scrolled; verify with pixel sampling".

## 2. Beginners in AI: "Claude Built a Scroll-Animated Site" (James Swierczewski, 2026-11-17)
Source: https://beginnersinai.org/claude-scroll-animated-website/ (fetched 2026-11-27, HTTP 200)
- Not a skill itself; a walkthrough of Nate Herk's ScrollCraft skill (https://github.com/nateherkai/scroll-craft) with photos only (no generation), run on Haiku.
### (1) Prompt structure (their template, verbatim)
```
Use the Scrollcraft skill in scroll-craft/plugins/nateherk-design/skills/scroll-craft/SKILL.md to build a scroll-animated website for [who or what the site is about]. The photos are in the photos folder. Give the page a [describe the look] feel: open with [your strongest photo], then take visitors through [the sections you want, in order], with a short introduction, photo gallery and a clear contact section. Make the movement feel smooth without getting in the way of reading or navigation. Make it work on a phone, respect reduced-motion settings, and let people navigate with a keyboard. Use only the supplied photos; do not use paid services or API keys. Keep everything in this project folder, do not publish anything, and open the finished site in your browser preview. Check the scrolling, navigation and phone layout, and tell me what worked and what didn't.
```
Skeleton: skill path -> subject -> asset location -> look -> opening shot -> ordered sections -> motion restraint -> a11y constraints (phone, reduced motion, keyboard) -> asset/spend bans -> sandbox (no publish) -> self-check + honest report.
### (2) Storyboard: opening mountain photo pulls back with text; Dolomites, Greece, Bali; horizontal gallery that "travels sideways as you scroll down"; contact. 3 photos cropped into 6 gallery images.
### (3) Frames: none generated; supplied stills only.
### (4) Choreography: hero zoom-out + text; horizontal pan gallery. No library details given.
### (5) Fallbacks/verification: Claude found 2 defects in preview ("headings that disappeared too soon as you scrolled, and a contact button that was cut off in its phone-sized view"). Article flags simulated phone != real phone. Cites MDN prefers-reduced-motion and W3C "Animation from Interactions".

## 3. MindStudio: "ScrollCraft: The Free Claude Skill That Fixes Boring AI Websites" (2026-08-23)
Source: https://www.mindstudio.ai/blog/claude-skills-scrollcraft-website-design (fetched 2026-11-27, HTTP 200)
- Describes ScrollCraft in 3 phases: interview, generation, verification.
- (1) Interview questions named: what the visitor sees first, "what one sentence the visitor should believe by the end", what real assets exist, and "what one thing the site should do that no other site the user has seen does" (the "signature move").
- (3) Asset gen via fal.ai (needs API key; without it, works off supplied assets). NOTE: the current SKILL.md uses kie.ai (KIE_AI_API_KEY), so the article is out of date vs the repo.
- (4) Assets "synced to scroll triggers so that specific images, stats, or animations appear at specific scroll positions". No numbers.
- (5) Verification: screenshots of key sections inspected before handoff. Build ~30 minutes.
- No frame counts, formats or library names given. Partly promotional (Remy ads inline).

## 3b. (Bonus, primary for 2 and 3) nateherkai/scroll-craft SKILL.md + references
Source: https://github.com/nateherkai/scroll-craft/blob/main/plugins/nateherk-design/skills/scroll-craft/SKILL.md, references/devices.md, references/verify.md, scripts/encode.sh (read via gh api 2026-11-27). This is the most sophisticated prompt in the set.
### (1) Headings verbatim
```
---
name: scroll-craft
description: > ...verify desktop, mobile, and reduced-motion scroll states visually. Use for "scrollcraft", ...
allowed-tools: Bash, Read, Write, Edit, Glob, Grep, AskUserQuestion
---
# scroll-craft
## What this is not
## Standing hero preference
## Approved collection standard
## Step 0: The brief and creative authority
## Bootstrap
### The workspace
### The rest
## Step 1: The brief, journey first
## Step 2: Grammar, gate, then score
## Step 3: Generate the assets
## Step 4: Build the page
## Step 5: Verify by scrolling it
## Hard rules
## Output
```
Opening line: "Scroll is the only input every visitor already knows how to use. This skill treats it as a timeline". "What you produce" lists artifacts up front (brief, page grammar, journey map, feeling curve with one peak, scroll score, signature move, assets, HTML, screenshot strip). Detail pushed to ~10 reference files read on demand (devices, worlds, uniqueness, feel, hero-depth, taste, verify, assets, worldflight, approved-collection).
- "Four rules ... are the spine": variety is the product (>=4 device families, never same twice in a row); photographic world, clay diorama banned; "No continuous chain"; structure is a separate axis.
- Delegation clause: if user delegates, write a "Self-authored under explicit creative delegation" brief; if unreachable, mark "Self-authored, not interviewed".
- Hard rules as a Never | Instead table (incl. "Em dash anywhere visible", "Invented statistics in a counter", "Text baked into a generated image", "A 'scroll' cue, arrow, or animated mouse icon", "`01 / 06` section counters").
- Output contract: report grammar + why other seven lost, signature move, fingerprint gate result, journey, feeling curve + peak, feel-check diff, score table, what was verified and what was not.
### (2) Storyboard format
- Interview: 8 questions in one pass (vibe 3-5 words + refs from any medium "Not 'sites you like'"; journey in their words; energy curve; feeling stage by stage + ONE moment; signature move; distance from premium-minimal; one world vs distinct scenes; existing assets) -> BRIEF.md with feeling curve, peak, "It's the site where ___".
- Journey: 4-7 beats, verbatim example `1 Recognition / 2 Tension / 3 Turn / 4 Substance / 5 Range / 6 Commitment`. "Sections serve beats; a section that serves no beat is cut".
- Score table `| Beat | Device | Why this one |` (devices: scrub, pin+kinetic, reveal, pan, parallax, count, flow, pointer, drift).
- Checks: >=4 device families; at most two `scrub` acts; no adjacent acts with same feeling; peak gets largest span; 8-14 viewport-heights is a pacing reference "not a quota"; fingerprint gate: differ from every prior build on >=4 of 6 dimensions.
### (3) Frame pipeline: VIDEO, not image sequence
- kie.ai `still` (16:9) -> `shot` 5s clip -> `encode.sh`: desktop 1080p `-g 8` crf 20; mobile 720p `-g 4` crf 24; libx264 high, `-sc_threshold 0`, `+faststart`, audio stripped. "Encode for scrubbing, not playback ... seeking walks from the previous keyframe. A normal web encode plays perfectly and scrubs like mud." Grain-heavy worlds: crf 22-23.
- "One style preamble, reused verbatim in every prompt" for consistency across generations; look at every asset before use.
### (4) Choreography (devices.md)
- `data-sc-span` 2.2-3.0 viewport-heights for a hero ("Below 1.8 the clip flies past; above 3.5 the reader starts wondering whether the page is broken"); `data-sc-dwell` 0-0.6 time remap so camera settles mid-act where copy peaks.
- Cues: `data-sc-cue="0.08 0.62 0.34"` on copy blocks.
- "Clip time is not cue time": clip mapped across the stage's entire visible life (one viewport before + after the pin) to avoid frozen first/last frames while sliding; cues use pinned `p`.
- Playhead lerp 0.18/frame (1.0 under reduced motion); deadband 8ms desktop / 20ms mobile; seek coalescing (no new seek while decoder resolving).
### (5) Fallbacks
- Clip fetched as Blob (seeks without HTTP range support); fetch skipped entirely under reduced motion; poster `<img>` webp held until a real video frame paints.
- Separate mobile clip `data-sc-src-mobile` (720p, denser GOP).
- iOS (verify.md): muted never-played video will not paint after seeks; engine primes with play()/pause() at loadedmetadata, retries on touchstart/touchend/pointerdown/click/scroll ("touchend" counts as activation, touchstart doesn't); play() promise or `seeking` can hang forever -> timer release, re-issue seek stuck past 700ms, reveal on 2.5s timeout. "every probe reported the hero clip scrubbing perfectly for four consecutive rounds while the real phone showed a frozen frame." Ships device-diag.html for on-phone MOVING/FROZEN verdicts.
- Verification harness: shoot.mjs at desktop, 390x844 mobile, and `--reduced-motion`; each act at 6 positions; reports dead scroll, cues never reaching full opacity, contrast at brightest frame; contact sheet the agent must read.

## 4. Builder.io: "Recreating Apple-style 3D scroll animations in Three.js and WebGL" (Steve Sewell, 2025-10-02)
Source: https://www.builder.io/blog/webgl-scroll-animation (client-rendered; curl got the shell, content read via WebFetch agent 2026-11-27)
- (1) Headings: "Starting with a little boilerplate"; "The code" (Load and preload the model / Track scroll progress / Build a rig that maps progress to transforms / Put it together with environment and lighting); "Faster loops with a visual editor". Prompt (verbatim, reassembled): "After the hero, I want to add a scroll animation with a 3D model of an iMac. I attached some storyboard illustrations. During the scroll, the model should be viewed from the front, then rotate and translate to the left side, then rotate and translate to the top. This will give a front, side, and top view of the model." + attached drawing + GLTF. First result "too zoomed in", fixed by follow-up prompts.
- (2) Storyboard = hand-drawn key states (front, side, top); article: storyboard "removes guesswork". Suggested: "Define waypoints at 0, 0.33, 0.66, 1 and interpolate between them."
- (3) Real-time 3D: free iMac GLTF (Sketchfab) via React Three Fiber; no frames. "Keep textures compressed and meshes decimated". No sizes given.
- (4) No GSAP/Lenis. `progress = scrollY / (scrollHeight - innerHeight)`; `targetY = Math.PI*0.5*progress`; per-frame lerp `min(dt*6,1)`. Outer div 200vh, canvas 100vh; camera `[0,0,3.2]`, fov 35. No text overlay timing.
- (5) `useGLTF.preload` to avoid pop-in; Suspense fallback null. "Test on slower devices and adjust lerp speed". Nothing on mobile, DPR, reduced motion, posters, iOS.

## 5. Mejba: "3D Scroll Animations with AI: The Apple Technique"
Source: https://www.mejba.me/3d-scroll-animations-ai-claude-code (redirects to /blog/...; fetched 2026-11-27, HTTP 200; author/date not found in markup)
- (1) No skill; a 3-step pipeline + one build prompt described in prose: "Next.js and Tailwind, frames served from /public/frames/, a <canvas> renderer, scroll position mapped linearly to frame index, full pre-load with a progress indicator before the animation enables, the section pinned via position: sticky, draws inside requestAnimationFrame, background #0F172A." Advises feeding Claude "a markdown file of domain best practices before the build prompt".
- (2) Storyboard = two keyframes: start state and end state ("describe only the delta"). Keep end state "physically logical — assembly, rotation, transparency, color shift".
- (3) Nano Banana 2 keyframes (via Higgsfield) -> Kling 3.0 start/end-frame video at 1080p, "Turn prompt auto-enhance off", match aspect ratio. Exact page hex in every image prompt ("#0F172A") to avoid a visible seam. Extraction: `ffmpeg -i transition.mp4 -vf "fps=30" -c:v libwebp -quality 85 frames/frame_%04d.webp`. 4s x 30fps = 120 frames at 30-60KB = 5-8MB. JPEG first attempt 14MB; WebP-85 "halved it". 10s/300 frames was too long.
- (4) Pinned height rule "around 100vh × (frames ÷ 30)"; 200vh simple reveals, 400vh deconstructions. Linear progress->frame. rAF-throttled draws, canvas size set in JS not CSS, `will-change: transform`.
- (5) Measured: 120 WebP = 6.4MB; initial load 0.8s on 50Mbps, frames +2.1s (4.8s throttled 3G); Lighthouse 91 desktop / 78 mobile; TBT 12ms. Mobile: "serve 60 frames (every other one) below a breakpoint, or fall back to a simple CSS animation on slow connections." Canvas constrained to `max-width: 1080px` (1080p frames on 4K look like a zoomed JPEG). Argues against `<video>` currentTime scrubbing: "jerky, inconsistent across devices, and terrible on mobile Safari". No reduced-motion mention.

## 6. Codrops: "Choreographing Kinetic Typography on Scroll with GSAP" (2026-11-10)
Source: https://tympanus.net/codrops/?p=125579 (curl and WebFetch got 403; read via Exa fetch 2026-11-27, first 20k chars, so tail of article (trails/grid/any a11y section) not read)
- (1) Headings: Concept; Implementation > Set Up the Layout / Connect the Scroll to a Timeline / Give the Reader Time with SlowMo / Smooth the Scroll with Lenis / Add Weight with a Zoom / Shape a Custom Ease / Animate Each Letter / Build the Colorful Trails. Human tutorial, no AI prompt. Each heading = one motion-design principle layered onto the previous build.
- (2) Storyboard: one word per `.step` ("Do not scroll" -> "Do" / "Not" / "Scroll"); "animate a few words at a time, at the same pace you would read them out loud". Real HTML text "so screen readers can read the message too".
- (3) No frames; DOM text (canvas suggested "if performance matters" for trails; 6 ghost spans per char).
- (4) Each step `200lvh`; inner `position: fixed; top: calc(50lvh - 50svh); height: 100svh` (stable centre against mobile URL bar). ScrollTrigger `start:'top bottom', end:'bottom bottom'`, onUpdate -> paused timeline `.progress(self.progress)`. Intro fades at `progress*3`. Ease `slow(0.25,0.95,false)` so text dwells centred for reading; zoom scale 0.3->1, duration 0.6 at offset 0.2, CustomEase; SplitText chars, stagger 0.05, transform-origin per char relative to word centre. Lenis wired: `lenis.on('scroll', ScrollTrigger.update)`, `gsap.ticker.add(t=>lenis.raf(t*1000))`, `gsap.ticker.lagSmoothing(0)`.
- (5) Run SplitText after fonts load; `will-change: transform` on ghosts. Reduced motion not seen in the portion read.

## Common skeleton
Synthesised from sources 1, 3b, 2, 5 (URLs above).
1. Frontmatter: name + trigger-heavy description (what it builds + literal trigger phrases). [1, 3b]
2. Mental model first: "it is a canvas image-sequence scrub, not Three.js" [1] / "scroll is a timeline, the wheel is a scrubber" [3b]. Name what it is NOT [3b].
3. Deliverables list up front (brief, journey, score, assets, page, proof screenshots). [3b]
4. Brief/interview: subject, audience, the one belief at the end, the one action, vibe, existing assets; delegation and "self-authored" marking when no human. [3b, 3]
5. Journey: 4-7 beats, each a shift in what the visitor knows or feels; section with no beat is cut. [3b]
6. Score table: beat | device | why; plus feeling curve and a single peak with the most scroll room. [3b]
7. Constraints block: max heavy acts (2 scrubs), span ranges per act (2.2-3.0vh hero; 200-400vh; 100vh x frames/30). [3b, 5]
8. Asset pipeline with pinned tools/params: keyframe (exact bg hex, one verbatim style preamble) -> start/end or start-frame video, plain motion prompt, no hard cuts, no auto-enhance. [1, 3b, 5]
9. Encode step with numbers: frames (120-180, 1280-1600px, WebP q85 or JPEG q80-88) or scrub video (1080p g8 / 720p g4). [1, 3b, 5]
10. Engine invariants, as a fixed template not regenerated: sticky stage, clamp progress, idx=floor(p*(n-1)), redraw on change, cover-fit, DPR<=2, rAF/Lenis loop. [1, 5]
11. Copy rules: real HTML text, cue windows [in, peak, out], dwell easing so text is readable at centre. [1, 3b, 6]
12. Mobile + reduced-motion as authored variants, not afterthoughts. [3b, 2]
13. Hard rules table "Never | Instead". [3b]
14. Verification: scripted screenshots at N positions per act, desktop/390x844/reduced-motion; agent must look at the contact sheet; real-phone caveat. [3b, 2]
15. Output report: what was built, what was verified, what was NOT verified. [3b, 2]

## Known failure modes
- Weight: JPEG sequences hit 14MB for 120 frames [5]; 300 frames "painful pre-load" [5]; repo targets "<~15MB/section" with up to several sections, all preloaded eagerly with no budget or progress gate [1]. Repo doc says 1600/q88 while its script defaults to 1280/q80 [1].
- Mobile: Lighthouse 78 mobile vs 91 desktop for 6.4MB [5]; fix suggested = half frames below a breakpoint [5]; the GitHub skill does none of this [1].
- Video scrubbing jank: sparse GOP "scrubs like mud" [3b]; currentTime scrubbing "terrible on mobile Safari" [5]; 1:1 scroll writes stutter, need lerp + deadband + seek coalescing [3b].
- iOS Safari: muted never-played video won't paint after seeks; play() promise / `seeking` can hang forever; one-shot prime loses a race with first touch; Low Power Mode; headless Chrome passed 4 rounds while the phone was frozen [3b verify.md]. Mobile URL bar resizes viewport: use lvh/svh [6].
- Frozen ends: clip mapped to pinned travel freezes while the stage slides in/out [3b].
- Visual seams: off-by-a-shade generated background vs page bg [5]; 1080p frames stretched to 4K [5]; hard cuts look wrong scrubbed backward [1].
- Verification blind spots: headless screenshots blank sticky canvases [1]; simulated phone != real phone [2, 3b].
- Accessibility: repo skill has no reduced-motion, no poster, text overlays as opacity-only [1]; Builder.io and Mejba omit reduced motion entirely [4, 5]. Good practice: skip clip fetch under reduced motion, write final counter values, real HTML text, keyboard nav [3b, 2, 6].
- Template sameness: identical diorama/centred copy/"01 / 06"/scroll-cue sites; ScrollCraft bans these and runs a fingerprint gate [3b].
