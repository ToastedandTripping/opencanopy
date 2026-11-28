// Scroll player: the reader's scroll moves a playhead through pre-rendered frames.
// Everything is relative to this page: series.json, frames.json, beats.json, facts.json,
// hi/fNNNN.webp, lo/fNNNN.webp. Nothing is drawn live except HTML text and numbers.
(function () {
  'use strict';

  var q = new URLSearchParams(location.search);
  var DEBUG = q.get('debug') === '1';
  var LERP = 0.18;
  var MAX_INFLIGHT = 4;
  // Bytes of frames fetched before the reader's first scroll. The 2 MB budget includes the page
  // (about 59 KB), the fonts (about 74 KB) and up to MAX_INFLIGHT frames already in flight when
  // the cap bites (about 4 x 65 KB on hi), so the frame cap sits at 1.45 MB. Measured 2026-11-27:
  // at 1.7 MB the hi tier reached 2,044,865 bytes before the first scroll.
  var PRE_SCROLL_CAP = 1450000;
  var RISE = 6;                 // frames over which the clock and the figures appear (Saul 1.4)
  var GREEN_FRAME = 97;         // the green figure appears from this frame (brief section 5)
  var STILLS = [9, 29, 53, 74, 89, 106, 134]; // reduced motion: one still per beat at its midpoint (Saul 1.6, Jen C5)
  var TOP_GRAD_IN = 0.64, TOP_GRAD_FULL = 0.87; // K4 to K5 (Saul 1.3)

  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage'), canvas = $('screen'), ctx2d = canvas.getContext('2d');
  var yearEl = $('year'), redEl = $('red'), greenEl = $('green'), figRed = $('fig-red'), figGreen = $('fig-green');
  var beatsEl = $('beats'), dbg = $('debug'), gradTop = $('grad-top'), mapLink = $('maplink');

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- tier ----
  function pickTier() {
    if (q.get('tier') === 'lo') return 'lo';
    if (q.get('tier') === 'hi') return 'hi';
    var c = navigator.connection || {};
    if (c.saveData) return 'lo';
    if (/^(slow-2g|2g|3g)$/.test(c.effectiveType || '')) return 'lo';
    if (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 4) return 'lo';
    if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4) return 'lo';
    return 'hi';
  }
  var tier = pickTier();
  var N = 0; // set once frames.json is read
  var frameUrl = function (i) { return tier + '/f' + String(i).padStart(4, '0') + '.webp'; };
  // lo tier: even frames plus the last frame (the hand-over frame always exists)
  var nearestAvailable = function (i) { if (tier === 'hi' || i === N - 1) return i; return i - (i % 2); };

  // ---- formatting: floor to the nearest 100, never round up; comma thousands, as the copy (Jen C4) ----
  function fmtHa(ha) {
    var v = Math.max(0, Math.floor((ha || 0) / 100) * 100);
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function haAtYear(series, year) {
    var ys = series.years, v = 0;
    for (var k = 0; k < ys.length; k++) { if (ys[k] <= year) v = series.loggedHa[k]; else break; }
    return v;
  }
  function firstYearWithLogging(series) {
    for (var k = 0; k < series.years.length; k++) if (series.loggedHa[k] > 0) return series.years[k];
    return Infinity;
  }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

  // ---- beat slots: {f:key.field} filled from facts.json; an unfilled slot shows "[missing]" ----
  var SLOT = /\{f:([A-Za-z0-9_]+)\.([A-Za-z0-9_]+)\}/g;
  function fillSlots(text, facts) {
    return text.replace(SLOT, function (m, key, field) {
      var f = facts && facts[key];
      if (!f || f[field] === undefined || f[field] === null) return '[missing]';
      return String(f[field]);
    });
  }
  function factsUsed(beats) {
    var keys = [];
    beats.forEach(function (b) {
      if (b.fact && keys.indexOf(b.fact) < 0) keys.push(b.fact);
      var m; SLOT.lastIndex = 0;
      while ((m = SLOT.exec(b.text || ''))) if (keys.indexOf(m[1]) < 0) keys.push(m[1]);
    });
    return keys;
  }
  function slotValues(key, beats, facts) {
    var vals = [];
    beats.forEach(function (b) {
      var m; SLOT.lastIndex = 0;
      while ((m = SLOT.exec(b.text || ''))) if (m[1] === key) {
        var f = facts && facts[key];
        var v = (!f || f[m[2]] === undefined || f[m[2]] === null) ? '[missing]' : String(f[m[2]]);
        if (vals.indexOf(v) < 0) vals.push(v);
      }
    });
    return vals;
  }
  function linkify(parent, text) {
    // https URLs become links; everything else is text
    var re = /https:\/\/[^\s,)]+/g, last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
      var a = document.createElement('a'); a.href = m[0]; a.textContent = m[0]; a.rel = 'noopener'; parent.appendChild(a);
      last = m.index + m[0].length;
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
  }
  function renderSources(beats, facts) {
    var list = $('sources-list');
    // every fact the film rests on, in facts.json order, including ones moved off screen (Jen F7)
    var keys = factsUsed(beats);
    Object.keys(facts || {}).forEach(function (k) { if (facts[k] && facts[k].label && keys.indexOf(k) < 0) keys.push(k); });
    keys.sort(function (a, b) { var o = Object.keys(facts || {}); return o.indexOf(a) - o.indexOf(b); });
    keys.forEach(function (key) {
      var f = facts && facts[key];
      var dt = document.createElement('dt');
      var shown = f && f.shown ? f.shown : slotValues(key, beats, facts).join(', ');
      dt.textContent = ((f && f.label) || key) + ': ' + (shown || '[missing]');
      list.appendChild(dt);
      var dd1 = document.createElement('dd');
      dd1.textContent = f && (f.method || f.derivation) ? (f.method || f.derivation) : '[missing] method';
      list.appendChild(dd1);
      var dd2 = document.createElement('dd');
      if (f && f.source) { dd2.appendChild(document.createTextNode('Source: ')); linkify(dd2, String(f.source)); }
      else dd2.textContent = 'Source: not recorded in facts.json';
      list.appendChild(dd2);
    });
    if (!keys.length) $('sources').hidden = true;
  }

  function getJSON(u) { return fetch(u, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }); }

  // ---- byte accounting ----
  var frameBytes = 0, bytesAtFirstScroll = null, firstScrolled = false;
  function pageBytes() {
    var t = 0;
    try {
      var nav = performance.getEntriesByType('navigation')[0];
      if (nav) t += nav.transferSize || nav.encodedBodySize || 0;
      performance.getEntriesByType('resource').forEach(function (e) { t += e.transferSize || e.encodedBodySize || 0; });
    } catch (e) {}
    return t;
  }

  Promise.all([
    getJSON('series.json'), getJSON('frames.json'),
    getJSON('beats.json').catch(function () { return []; }),
    getJSON('facts.json').catch(function () { return null; }),
  ]).then(function (r) { start(r[0], r[1], r[2], r[3]); })
    .catch(function (e) { console.error(e); redEl.textContent = 'The record could not be loaded.'; });

  function start(series, framesFile, beats, facts) {
    var frames = Array.isArray(framesFile) ? framesFile : framesFile.frames;
    var clockIn = Array.isArray(framesFile) ? 0 : (framesFile.clockIn || 0);
    var n = frames.length; N = n;
    var last = frames[n - 1];
    var lng = last.center[0], lat = last.center[1];
    var hash = '#lat=' + lat.toFixed(4) + '&lng=' + lng.toFixed(4) + '&z=' + last.zoom.toFixed(1) + '&layers=forest-age';
    $('cta').href = 'https://opencanopy.ca/map' + hash;
    mapLink.href = 'https://opencanopy.ca/map' + hash;
    if (series.valley && series.valley.name) $('valley-name').textContent = series.valley.name;

    var firstRedYear = firstYearWithLogging(series);
    var firstRedFrame = n; // first frame whose year has loggedHa > 0
    for (var i = 0; i < n; i++) if (frames[i].year >= firstRedYear) { firstRedFrame = i; break; }
    var ogText = typeof series.ogHaToday === 'number' ? fmtHa(series.ogHaToday) : '[missing]';

    // The instrument always describes the drawn frame (its year), never the frame we wanted.
    function readout(i) {
      var y = frames[i].year;
      return {
        year: String(y),
        yearOpacity: clamp01((i - clockIn + 1) / RISE),
        red: fmtHa(haAtYear(series, y)),
        redOpacity: clamp01((i - firstRedFrame + 1) / RISE),
        green: ogText,
        greenOpacity: clamp01((i - GREEN_FRAME + 1) / RISE),
      };
    }

    beats = beats.map(function (b) { return { from: b.from, to: b.to, fact: b.fact, text: fillSlots(b.text || '', facts), raw: b.text }; });
    renderSources(beats.map(function (b) { return { fact: b.fact, text: b.raw }; }), facts);

    if (reduced) return startReduced(series, frames, beats, readout, hash);

    // ---- pinned act: 100 svh per 30 frames, never under 300 svh (450 svh for 135 frames) ----
    var act = $('act');
    act.style.height = 'max(calc(100svh * ' + n + ' / 30), 300svh)';

    // ---- beats ----
    var beatEls = beats.map(function (b) {
      var d = document.createElement('p');
      d.className = 'beat';
      d.textContent = b.text;
      beatsEl.appendChild(d);
      return { from: b.from, to: b.to, el: d, last: -1 };
    });
    // (in, hold, out): rise over the first part, hold, fall over the last 0.15 of the cue; the
    // position rises 6 CSS px on entry and does nothing on exit (Saul 1.4)
    function beatOpacity(b, p) {
      if (p < b.from || p > b.to) return 0;
      var span = b.to - b.from;
      var inEdge = Math.min(0.04, span / 4), outEdge = span * 0.15;
      if (p < b.from + inEdge) return (p - b.from) / inEdge;
      if (p > b.to - outEdge) return (b.to - p) / outEdge;
      return 1;
    }

    // ---- frames store ----
    var bitmaps = new Array(n), loadedCount = 0, inflight = 0, queued = new Uint8Array(n);
    function ladder() {
      var order = [], seen = new Uint8Array(n);
      var push = function (i) { i = nearestAvailable(i); if (i >= 0 && i < n && !seen[i]) { seen[i] = 1; order.push(i); } };
      push(0);
      [8, 4, 2, 1].forEach(function (step) { for (var i = 0; i < n; i += step) push(i); });
      push(n - 1);
      return order;
    }
    var order = ladder();
    // first pass = frame 0 plus every 8th; the rest waits until the reader is within a viewport of the act
    var firstPassLen = order.filter(function (i) { return i % 8 === 0; }).length;
    var nearAct = false;
    var cursor = 0;

    function canFetch() {
      if (cursor >= order.length) return false;
      if (cursor >= firstPassLen && !nearAct) return false;
      if (!firstScrolled && frameBytes >= PRE_SCROLL_CAP && cursor > 0) return false;
      return true;
    }
    function pump() {
      while (inflight < MAX_INFLIGHT && canFetch()) {
        var i = order[cursor++];
        if (queued[i]) continue;
        queued[i] = 1;
        inflight++;
        fetchFrame(i);
      }
    }
    function fetchFrame(i) {
      fetch(frameUrl(i))
        .then(function (r) { if (!r.ok) throw new Error('frame ' + i + ' ' + r.status); return r.blob(); })
        .then(function (b) { frameBytes += b.size; return createImageBitmap(b); })
        .then(function (bmp) { bitmaps[i] = bmp; loadedCount++; if (shownDrawn !== shown) dirty = true; })
        .catch(function (e) { console.warn(e); queued[i] = 0; })
        .then(function () { inflight--; pump(); });
    }

    // ---- canvas sizing (cover-fit, DPR capped at 2, or 1 on the lo tier) ----
    var cw = 0, ch = 0;
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, tier === 'lo' ? 1 : 2);
      var r = stage.getBoundingClientRect();
      cw = Math.max(1, Math.round(r.width * dpr));
      ch = Math.max(1, Math.round(r.height * dpr));
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; dirty = true; shownDrawn = -1; }
    }
    function nearestLoaded(i) {
      if (bitmaps[i]) return i;
      for (var d = 1; d < n; d++) {
        if (i - d >= 0 && bitmaps[i - d]) return i - d;
        if (i + d < n && bitmaps[i + d]) return i + d;
      }
      return -1;
    }
    function draw(i) {
      var j = nearestLoaded(i);
      if (j < 0) return -1;
      var bmp = bitmaps[j];
      var s = Math.max(cw / bmp.width, ch / bmp.height);
      var w = bmp.width * s, h = bmp.height * s;
      ctx2d.fillStyle = '#0a0a0c';
      ctx2d.fillRect(0, 0, cw, ch);
      ctx2d.drawImage(bmp, (cw - w) / 2, (ch - h) / 2, w, h);
      if (!stage.classList.contains('live')) stage.classList.add('live');
      return j;
    }

    // ---- scroll -> progress -> index ----
    // p is 0 while the stage slides in (frame 0 already on screen) and 1 while it slides out
    // (frame 134 holds), which is what Saul 1.2's last bullet asks for at the two ends.
    function progress() {
      var r = act.getBoundingClientRect();
      var travel = r.height - window.innerHeight;
      if (travel <= 0) return 0;
      // sub-pixel scroll positions leave p at 0.9998, which floor() would keep off the last frame
      if (travel + r.top < 1) return 1;
      return Math.min(1, Math.max(0, -r.top / travel));
    }
    var displayed = 0, shown = -1, shownDrawn = -1, dirty = true, lastReadout = -1, lastLink = -1, lastGrad = -1;
    var fpsFrames = 0, fpsT = performance.now(), fps = 0;
    if (tier === 'lo') LERP = 1.0; // smoothing off on the lo tier (Saul 1.6)

    function setReadout(i) {
      if (i === lastReadout) return;
      lastReadout = i;
      var c = readout(i);
      yearEl.textContent = c.year;
      yearEl.style.opacity = c.yearOpacity;
      redEl.textContent = c.red;
      figRed.style.opacity = c.redOpacity;
      greenEl.textContent = c.green;
      figGreen.style.opacity = c.greenOpacity;
    }

    function tick(now) {
      var p = progress();
      var target = Math.floor(p * (n - 1));
      displayed += (target - displayed) * LERP;
      if (Math.abs(target - displayed) < 0.02) displayed = target;
      var idx = Math.round(displayed);
      if (idx !== shown || dirty) {
        shown = idx;
        var drawnIdx = draw(idx);
        if (drawnIdx >= 0) shownDrawn = drawnIdx;
        dirty = false; // redrawn again when the index changes or a missing frame arrives
        if (drawnIdx >= 0) setReadout(drawnIdx);
      }
      for (var k = 0; k < beatEls.length; k++) {
        var o = Math.round(beatOpacity(beatEls[k], p) * 100) / 100;
        if (o !== beatEls[k].last) {
          beatEls[k].el.style.opacity = o;
          // rise 6 px on entry only: once past the in-edge, the position holds through the exit
          var rising = p < beatEls[k].from + Math.min(0.04, (beatEls[k].to - beatEls[k].from) / 4);
          beatEls[k].el.style.transform = 'translateY(' + (rising ? (6 * (1 - o)) : 0) + 'px)';
          beatEls[k].last = o;
        }
      }
      var g = Math.round(clamp01((p - TOP_GRAD_IN) / (TOP_GRAD_FULL - TOP_GRAD_IN)) * 100) / 100;
      if (g !== lastGrad) { gradTop.style.opacity = g; lastGrad = g; }
      var lastBeat = beatEls[beatEls.length - 1];
      var l = lastBeat ? Math.round(beatOpacity(lastBeat, p) * 100) / 100 : 0;
      if (lastBeat && p >= lastBeat.to - 0.0001) l = 1; // held open through the hand-over
      if (l !== lastLink) { mapLink.style.opacity = l; mapLink.classList.toggle('on', l > 0.5); lastLink = l; }
      fpsFrames++;
      if (now - fpsT >= 1000) { fps = Math.round(fpsFrames * 1000 / (now - fpsT)); fpsFrames = 0; fpsT = now; }
      if (DEBUG) renderDebug(idx, target);
      requestAnimationFrame(tick);
    }

    function renderDebug(idx, target) {
      dbg.textContent =
        'tier      ' + tier + '\n' +
        'index     ' + idx + ' drawn ' + shownDrawn + ' / ' + (n - 1) + ' (target ' + target + ')\n' +
        'loaded    ' + loadedCount + ' / ' + order.length + '\n' +
        'fps       ' + fps + '\n' +
        'frames KB ' + Math.round(frameBytes / 1024) + '\n' +
        'page KB   ' + Math.round(pageBytes() / 1024) + '\n' +
        'pre-scroll bytes ' + (bytesAtFirstScroll === null ? '(not scrolled; now ' + pageBytes() + ')' : bytesAtFirstScroll);
    }
    if (DEBUG) { dbg.hidden = false; }
    window.__player = {
      state: function () { return { tier: tier, n: n, shown: shown, drawn: shownDrawn, loaded: loadedCount, ladder: order.length, frameBytes: frameBytes, pageBytes: pageBytes(), bytesAtFirstScroll: bytesAtFirstScroll, fps: fps, nearAct: nearAct, firstRedFrame: firstRedFrame, clockIn: clockIn }; },
      snapshot: function () { return canvas.toDataURL('image/png'); },
    };

    function onFirstScroll() {
      if (firstScrolled) return;
      firstScrolled = true;
      bytesAtFirstScroll = pageBytes();
      window.removeEventListener('scroll', onFirstScroll);
      window.removeEventListener('wheel', onFirstScroll);
      window.removeEventListener('touchmove', onFirstScroll);
      pump();
    }
    window.addEventListener('scroll', onFirstScroll, { passive: true });
    window.addEventListener('wheel', onFirstScroll, { passive: true });
    window.addEventListener('touchmove', onFirstScroll, { passive: true });

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { nearAct = true; pump(); } });
    }, { rootMargin: '100% 0px 100% 0px' });
    io.observe(act);

    window.addEventListener('resize', resize);
    resize();
    setReadout(0);
    pump();
    requestAnimationFrame(tick);
  }

  // Reduced motion: five stills (frames 0, 35, 60, 116, 134), each with the year and the figures
  // the clock would show at that frame, its beat's copy as static text, and the same link last.
  function startReduced(series, frames, beats, readout, hash) {
    var n = frames.length;
    $('act').hidden = true;
    var wrap = $('stills');
    wrap.hidden = false;
    STILLS.forEach(function (want, k) {
      var i = nearestAvailable(Math.min(want, n - 1));
      var c = readout(i);
      var p = i / (n - 1);
      var fig = document.createElement('figure');
      fig.className = 'still';
      var img = document.createElement('img');
      img.src = frameUrl(i);
      img.alt = 'The Nahmint valley in ' + c.year + ': dated cuts in red, forest 250 years or older in green';
      img.loading = k === 0 ? 'eager' : 'lazy';
      img.width = tier === 'hi' ? 720 : 540; img.height = tier === 'hi' ? 1280 : 960;
      fig.appendChild(img);
      var gb = document.createElement('div'); gb.className = 'grad grad-bottom'; fig.appendChild(gb);
      var inst = document.createElement('div'); inst.className = 'instrument';
      var y = document.createElement('div'); y.className = 'year' + (c.yearOpacity > 0 ? '' : ' off'); y.textContent = c.year; inst.appendChild(y);
      var fr = document.createElement('div'); fr.className = 'figure figure-red' + (c.redOpacity > 0 ? '' : ' off');
      fr.innerHTML = '<div class="num"></div><div class="label">Logged, hectares</div>'; fr.firstChild.textContent = c.red; inst.appendChild(fr);
      var fg = document.createElement('div'); fg.className = 'figure figure-green' + (c.greenOpacity > 0 ? '' : ' off');
      fg.innerHTML = '<div class="num"></div><div class="label">250 years or older today, hectares</div>'; fg.firstChild.textContent = c.green; inst.appendChild(fg);
      fig.appendChild(inst);
      // the beat whose span holds this frame's progress (the later one wins where cues overlap)
      var text = '';
      beats.forEach(function (b) { if (p >= b.from && p <= b.to) text = b.text; });
      var cp = document.createElement('figcaption'); cp.className = 'copy';
      var pe = document.createElement('p'); pe.textContent = text; cp.appendChild(pe); fig.appendChild(cp);
      if (k === STILLS.length - 1) {
        var a = document.createElement('a'); a.className = 'maplink'; a.href = 'https://opencanopy.ca/map' + hash; a.textContent = 'Open the map here';
        fig.appendChild(a);
      }
      wrap.appendChild(fig);
    });
    window.__player = { state: function () { return { reduced: true, tier: tier, n: n, stills: STILLS }; } };
  }
})();
