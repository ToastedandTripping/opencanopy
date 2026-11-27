// Scroll player: the reader's scroll moves a playhead through pre-rendered frames.
// Everything is relative to this page: series.json, frames.json, beats.json, hi/fNNNN.webp, lo/fNNNN.webp.
(function () {
  'use strict';

  var q = new URLSearchParams(location.search);
  var DEBUG = q.get('debug') === '1';
  var LERP = 0.18;
  var MAX_INFLIGHT = 4;
  var PRE_SCROLL_CAP = 1700000; // bytes of frames fetched before the reader's first scroll (2 MB budget incl. page)

  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage'), canvas = $('screen'), ctx2d = canvas.getContext('2d');
  var yearEl = $('year'), haEl = $('ha'), beatsEl = $('beats'), dbg = $('debug');

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- tier ----
  function pickTier() {
    if (q.get('tier') === 'lo') return 'lo';
    if (q.get('tier') === 'hi') return 'hi';
    var c = navigator.connection || {};
    if (c.saveData) return 'lo';
    if (/^(slow-2g|2g|3g)$/.test(c.effectiveType || '')) return 'lo';
    if (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 2) return 'lo';
    return 'hi';
  }
  var tier = pickTier();
  var frameUrl = function (i) { return tier + '/f' + String(i).padStart(4, '0') + '.webp'; };
  var available = function (i) { return tier === 'hi' || i % 2 === 0; };
  var nearestAvailable = function (i) { return tier === 'hi' ? i : i - (i % 2); };

  // ---- formatting: floor to the nearest 100, never round up ----
  function fmtHa(ha) {
    var v = Math.max(0, Math.floor((ha || 0) / 100) * 100);
    return v.toLocaleString('en-US');
  }
  function haAtYear(series, year) {
    var ys = series.years, v = 0;
    for (var k = 0; k < ys.length; k++) { if (ys[k] <= year) v = series.loggedHa[k]; else break; }
    return v;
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

  Promise.all([getJSON('series.json'), getJSON('frames.json'), getJSON('beats.json').catch(function () { return []; })])
    .then(function (r) { start(r[0], r[1], r[2]); })
    .catch(function (e) { console.error(e); haEl.textContent = 'The record could not be loaded.'; });

  function start(series, frames, beats) {
    var n = frames.length;
    var last = frames[n - 1];
    var lng = last.center[0], lat = last.center[1];
    $('cta').href = 'https://opencanopy.ca/map#lat=' + lat.toFixed(4) + '&lng=' + lng.toFixed(4) + '&z=' + last.zoom.toFixed(1) + '&layers=forest-age';
    if (series.valley && series.valley.name) $('valley-name').textContent = series.valley.name;

    function caption(i) {
      var y = frames[i].year;
      return { year: String(y), ha: fmtHa(haAtYear(series, y)) };
    }
    function haLine(c) { return '<b>' + c.ha + '</b> hectares logged since ' + series.recordStart; }

    if (reduced) return startReduced(series, frames, caption, haLine);

    // ---- pinned act ----
    var act = $('act');
    act.style.height = 'max(calc(100svh * ' + n + ' / 30), 300svh)';

    // ---- beats ----
    var beatEls = beats.map(function (b) {
      var d = document.createElement('div');
      d.className = 'beat';
      d.textContent = b.text;
      beatsEl.appendChild(d);
      return { from: b.from, to: b.to, el: d, last: -1 };
    });
    function beatOpacity(b, p) {
      if (p < b.from || p > b.to) return 0;
      var edge = Math.min(0.04, (b.to - b.from) / 4);
      if (p < b.from + edge) return (p - b.from) / edge;
      if (p > b.to - edge) return (b.to - p) / edge;
      return 1;
    }

    // ---- frames store ----
    var bitmaps = new Array(n), loadedCount = 0, inflight = 0, queue = [], queued = new Uint8Array(n);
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

    // ---- canvas sizing (cover-fit, DPR capped at 2) ----
    var cw = 0, ch = 0;
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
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
      ctx2d.fillStyle = '#0b0d0b';
      ctx2d.fillRect(0, 0, cw, ch);
      ctx2d.drawImage(bmp, (cw - w) / 2, (ch - h) / 2, w, h);
      if (!stage.classList.contains('live')) stage.classList.add('live');
      return j;
    }

    // ---- scroll -> progress -> index ----
    function progress() {
      var r = act.getBoundingClientRect();
      var travel = r.height - window.innerHeight;
      if (travel <= 0) return 0;
      // sub-pixel scroll positions leave p at 0.9998, which floor() would keep off the last frame
      if (travel + r.top < 1) return 1;
      return Math.min(1, Math.max(0, -r.top / travel));
    }
    var displayed = 0, shown = -1, shownDrawn = -1, dirty = true, lastCaption = -1;
    var fpsFrames = 0, fpsT = performance.now(), fps = 0;

    function setCaption(i) {
      if (i === lastCaption) return;
      lastCaption = i;
      var c = caption(i);
      yearEl.textContent = c.year;
      haEl.innerHTML = haLine(c);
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
        // the year and hectares always describe the picture on screen, not the frame we wanted
        if (drawnIdx >= 0) setCaption(drawnIdx);
      }
      for (var k = 0; k < beatEls.length; k++) {
        var o = Math.round(beatOpacity(beatEls[k], p) * 100) / 100;
        if (o !== beatEls[k].last) { beatEls[k].el.style.opacity = o; beatEls[k].last = o; }
      }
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
      state: function () { return { tier: tier, n: n, shown: shown, drawn: shownDrawn, loaded: loadedCount, ladder: order.length, frameBytes: frameBytes, pageBytes: pageBytes(), bytesAtFirstScroll: bytesAtFirstScroll, fps: fps, nearAct: nearAct }; },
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
    setCaption(0);
    pump();
    requestAnimationFrame(tick);
  }

  function startReduced(series, frames, caption, haLine) {
    var n = frames.length;
    $('act').hidden = true;
    var wrap = $('stills');
    wrap.hidden = false;
    [0, 0.25, 0.5, 0.75, 1].forEach(function (f) {
      var i = nearestAvailable(Math.round(f * (n - 1)));
      var c = caption(i);
      var fig = document.createElement('figure');
      fig.className = 'still';
      var img = document.createElement('img');
      img.src = frameUrl(i);
      img.alt = 'The valley in ' + c.year + ', logged stands in red';
      img.loading = 'lazy';
      img.width = tier === 'hi' ? 720 : 540; img.height = tier === 'hi' ? 1280 : 960;
      var cap = document.createElement('figcaption');
      cap.innerHTML = '<strong>' + c.year + '</strong> ' + haLine(c);
      fig.appendChild(img); fig.appendChild(cap);
      wrap.appendChild(fig);
    });
    var lastYear = frames[n - 1].year;
    var text = 'By ' + lastYear + ', ' + fmtHa(haAtYear(series, lastYear)) + ' hectares of this valley had been logged since ' + series.recordStart + '.';
    if (typeof series.ogHaToday === 'number') text += ' ' + fmtHa(series.ogHaToday) + ' hectares of forest aged 250 years or more remain.';
    $('final').textContent = text;
    window.__player = { state: function () { return { reduced: true, tier: tier, n: n }; } };
  }
})();
