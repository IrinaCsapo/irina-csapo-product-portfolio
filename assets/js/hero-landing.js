/* The landing hero: the page's own dot texture gets up, arranges itself into
   interface, holds, and falls back. Built in the sandbox at /test/hero-landing/,
   which stays as the place to try changes.

   Everything is namespaced: the ids carry a hero26 prefix and the CSS lives
   under .hero26, because the Webflow stylesheet has 726 rules of its own on
   .hero and would otherwise reach straight into this. */
(function () {
  "use strict";

  // ---------- setup --------------------------------------------------------

  var hero   = document.getElementById('hero26');
  var fieldC = document.getElementById('hero26Field'), fx = fieldC.getContext('2d');
  var stageC = document.getElementById('hero26Stage'), sx = stageC.getContext('2d');
  var W = 0, H = 0, DPR = 1, TAU = Math.PI * 2;

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  var running = !reduced.matches;

  var CELL = 16, DOT = 2;
  // Inside a stage the grid is twice as fine as the field's. The layouts want
  // a dot every 8px or so and the field only has one every 16, so a block
  // fill asked for four times the dots that existed under it and three in
  // four of them were simply dropped — which is what the holes were. The
  // in-between ones sit at zero alpha until a layout needs them, so the
  // texture at rest is still exactly the field's.
  var SUB = 8;
  var INK = '0,6,69', SLATE = '59,70,97', PINK = '255,0,145', BLUE = '75,107,245';
  // A layout's dots are indexed into this, 0 being the grey the structure is
  // drawn in. Every colour here is one the site already uses.
  var VIOLET = '107,61,242', SKY = '123,140,255', ROSE = '255,77,174';
  var ACCENTS = [SLATE, PINK, BLUE, VIOLET, SKY, ROSE];
  var stages = [];
  var parts = [], mouse = { x: -9999, y: -9999, on: false, speed: 0 };
  var ripples = [], RIPPLE_LIFE = 1.45, RIPPLE_SPEED = 620, BAND = 32;

  function rnd(a, b) { return a + Math.random() * (b - a); }

  // ---------- the field ----------------------------------------------------
  // Painted once. It skips the cells the stage owns, because those are drawn
  // every frame by the particles instead and would otherwise be doubled.

  function stageAt(x, y) {
    for (var i = 0; i < stages.length; i++) {
      var st = stages[i];
      if (x > st.x - CELL && x < st.x + st.w + CELL &&
          y > st.y - CELL && y < st.y + st.h + CELL) return i;
    }
    return -1;
  }

  function paintField() {
    fx.setTransform(DPR, 0, 0, DPR, 0, 0);
    fx.clearRect(0, 0, W, H);
    fx.fillStyle = 'rgba(' + INK + ',.095)';
    for (var y = CELL / 2; y < H; y += CELL) {
      for (var x = CELL / 2; x < W; x += CELL) {
        if (stageAt(x, y) >= 0) continue;
        fx.fillRect(x - DOT / 2, y - DOT / 2, DOT, DOT);
      }
    }
  }

  // ---------- the layouts --------------------------------------------------
  // Each is a piece of interface described in a 100 by 60 box: outlines
  // sampled at an even spacing, blocks filled on their own little grid. The
  // dots are the points; nothing is ever stroked.

  // Two spacings, both set per stage and both in that stage's units. An
  // outline wants to read as a line, so it is sampled tighter than the grid:
  // the dots either side of it are close enough that the search still finds
  // one for each. A fill only wants to read as tone, and at the same spacing
  // it would ask for four times what the grid holds.
  var STEP = 2, STEPF = 2;
  // The path is measured before anything is placed, and the step is shrunk so
  // that a whole number of them fits it exactly. The leftover at the end of a
  // closed loop has nowhere to go otherwise: it never wraps round to where the
  // loop began, so every outline carried one gap of between one and two steps,
  // always at the same corner. On an open path the same trick lands the last
  // dot on the end point, so two lines that meet share a dot instead of
  // stopping short of each other.
  function walk(pts, step, out, accent, closed) {
    var n = closed === false ? pts.length - 1 : pts.length, acc = 0, i, a, b, len;
    var total = 0;
    for (i = 0; i < n; i++) {
      a = pts[i]; b = pts[(i + 1) % pts.length];
      total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    if (total <= 0) return;
    step = total / Math.max(1, Math.round(total / step));
    for (i = 0; i < n; i++) {
      a = pts[i]; b = pts[(i + 1) % pts.length];
      var dx = b[0] - a[0], dy = b[1] - a[1];
      len = Math.hypot(dx, dy);
      if (!len) continue;
      var d = -acc;
      while (d + step <= len + 1e-9) {
        d += step;
        out.push([a[0] + dx * d / len, a[1] + dy * d / len, accent || 0]);
      }
      acc = len - d;
    }
  }

  function box(out, x, y, w, h, r, accent) {
    var pts = [], k = 5;
    function arc(cx, cy, a0, a1) {
      for (var i = 0; i <= k; i++) {
        var a = a0 + (a1 - a0) * i / k;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
    }
    arc(x + w - r, y + r, -Math.PI / 2, 0);
    arc(x + w - r, y + h - r, 0, Math.PI / 2);
    arc(x + r, y + h - r, Math.PI / 2, Math.PI);
    arc(x + r, y + r, Math.PI, Math.PI * 1.5);
    walk(pts, STEP, out, accent, true);
  }

  function block(out, x, y, w, h, accent) {
    var sp = STEPF;
    for (var py = y + sp / 2; py < y + h; py += sp)
      for (var px = x + sp / 2; px < x + w; px += sp) out.push([px, py, accent || 0]);
  }

  function bar(out, x, y, w, h, accent) { block(out, x, y, w, h, accent); }
  function seg(out, x1, y1, x2, y2, accent) {
    walk([[x1, y1], [x2, y2]], STEP, out, accent, false);
  }

  var LAYOUTS = [
    ['A card', function (o) {
      box(o, 26, 2, 48, 56, 3);
      block(o, 30, 6, 40, 19, 2);
      bar(o, 30, 29, 28, 1.8);
      bar(o, 30, 35, 38, 1.2);
      bar(o, 30, 39, 32, 1.2);
      box(o, 30, 46, 20, 8, 4, 1);
    }],
    ['A list', function (o) {
      for (var i = 0; i < 4; i++) {
        var y = 4 + i * 13.5;
        box(o, 15, y, 70, 11, 2);
        block(o, 18, y + 3, 6, 5, 4);
        bar(o, 27, y + 3.2, 30, 1.5);
        bar(o, 27, y + 7, 19, 1.1);
        if (i === 1) box(o, 73, y + 3.5, 9, 4, 2, 1);
      }
    }],
    ['A form', function (o) {
      bar(o, 24, 7, 13, 1.2);
      box(o, 24, 10.5, 52, 10, 2);
      bar(o, 24, 25, 17, 1.2);
      box(o, 24, 28.5, 52, 10, 2, 3);
      box(o, 24, 44, 52, 11, 5.5, 1);
    }],
    ['The numbers', function (o) {
      seg(o, 17, 5, 17, 51);
      seg(o, 17, 51, 85, 51);
      var hs = [19, 31, 13, 41, 25, 35], ac = [0, 4, 0, 2, 0, 3];
      for (var i = 0; i < hs.length; i++)
        block(o, 23 + i * 10.5, 51 - hs[i], 7.5, hs[i], ac[i]);
    }],
    ['A system', function (o) {
      var ac = [0, 3, 1, 2, 0, 4];
      for (var r = 0; r < 2; r++) for (var c = 0; c < 3; c++) {
        var x = 19 + c * 22.5, y = 8 + r * 25, a = ac[r * 3 + c];
        box(o, x, y, 19, 19, 3, a);
        bar(o, x + 3.5, y + 13, 12, 1.2);
      }
    }],
    // A phone. The units are square — the stage is always 100 by 60 and
    // always 5:3 on screen — so 30 by 58 really is a tall, narrow handset.
    ['A phone', function (o) {
      box(o, 35, 1, 30, 58, 6);
      bar(o, 45, 4.5, 10, 1);
      block(o, 39, 9, 22, 13, 2);
      bar(o, 39, 25, 16, 1.4);
      bar(o, 39, 29, 21, 1.1);
      bar(o, 39, 33, 13, 1.1);
      box(o, 39, 38, 15, 6, 3, 1);
      seg(o, 36, 48, 64, 48);
      for (var i = 0; i < 3; i++) block(o, 41 + i * 8.5, 51.5, 4, 3.5, i === 1 ? 3 : 0);
    }],
    ['A web app', function (o) {
      box(o, 8, 5, 84, 50, 3);
      seg(o, 8, 13.5, 92, 13.5);
      for (var i = 0; i < 3; i++) block(o, 11.5 + i * 4.2, 8, 2, 2, i === 0 ? 1 : 0);
      seg(o, 30, 13.5, 30, 55);
      for (var j = 0; j < 4; j++) bar(o, 12, 19 + j * 7, 13, 1.2, j === 1 ? 2 : 0);
      block(o, 34, 18, 54, 14, 4);
      bar(o, 34, 35, 30, 1.4);
      bar(o, 34, 39, 44, 1.1);
      bar(o, 34, 43, 38, 1.1);
      box(o, 34, 47, 17, 5.5, 2.75, 1);
    }],
    // Two variants, one of them winning: the right-hand panel is drawn in the
    // accent and its bar is the taller of the pair.
    ['A B test', function (o) {
      box(o, 9, 5, 37, 50, 3);
      box(o, 54, 5, 37, 50, 3, 1);
      block(o, 14, 10, 27, 9, 0);
      bar(o, 14, 22, 18, 1.2);
      bar(o, 14, 26, 23, 1.1);
      seg(o, 14, 48, 41, 48);
      block(o, 20, 38, 9, 10, 0);
      block(o, 59, 10, 27, 9, 3);
      bar(o, 59, 22, 18, 1.2);
      bar(o, 59, 26, 23, 1.1);
      seg(o, 59, 48, 86, 48);
      block(o, 65, 31, 9, 17, 1);
    }]
  ];

  // ---------- the particles ------------------------------------------------
  // Three stages side by side, each running its own cycle. A particle belongs
  // to whichever stage it sits in, and knows nothing about the others.

  function buildParts() {
    parts = [];
    for (var i = 0; i < stages.length; i++) stages[i].mine = [];
    for (var y = CELL / 2; y < H; y += SUB) {
      for (var x = CELL / 2; x < W; x += SUB) {
        var si = stageAt(x, y);
        if (si < 0) continue;
        var onLattice = ((x - CELL / 2) % CELL === 0) && ((y - CELL / 2) % CELL === 0);
        var pt = { hx: x, hy: y, tx: x, ty: y, t: 0,
                   ox: 0, oy: 0, vx: 0, vy: 0, field: onLattice,
                   accent: 0, on: false, delay: 0, st: si };
        parts.push(pt);
        stages[si].mine.push(pt);
      }
    }
  }

  // Targets go to the nearest particle of that stage that is still free,
  // found through a bucket grid. Pairing them in any fixed order instead
  // sends dots sailing across the panel, and the whole point is that they
  // snap into place from where they already are.
  function assign(st, targets) {
    var bs = CELL, mine = st.mine;
    var cols = Math.max(1, Math.ceil(st.w / bs) + 2);
    var rows = Math.max(1, Math.ceil(st.h / bs) + 2);
    var ox = st.x - bs, oy = st.y - bs;
    var buckets = [], i;
    for (i = 0; i < cols * rows; i++) buckets.push([]);
    for (i = 0; i < mine.length; i++) {
      var q = mine[i];
      q.on = false; q.tx = q.hx; q.ty = q.hy; q.accent = 0;
      var bxi = Math.min(cols - 1, Math.max(0, ((q.hx - ox) / bs) | 0));
      var byi = Math.min(rows - 1, Math.max(0, ((q.hy - oy) / bs) | 0));
      buckets[byi * cols + bxi].push(q);
    }
    st.dropped = 0;
    for (var k = 0; k < targets.length; k++) {
      var t = targets[k];
      var cx = Math.min(cols - 1, Math.max(0, ((t[0] - ox) / bs) | 0));
      var cy = Math.min(rows - 1, Math.max(0, ((t[1] - oy) / bs) | 0));
      var best = null, bestD = Infinity;
      for (var ring = 0; ring < 8 && !best; ring++) {
        for (var by = cy - ring; by <= cy + ring; by++) {
          if (by < 0 || by >= rows) continue;
          for (var bx2 = cx - ring; bx2 <= cx + ring; bx2++) {
            if (bx2 < 0 || bx2 >= cols) continue;
            if (ring && Math.abs(by - cy) !== ring && Math.abs(bx2 - cx) !== ring) continue;
            var list = buckets[by * cols + bx2];
            for (var j = 0; j < list.length; j++) {
              var w = list[j];
              if (w.on) continue;
              var d = (w.hx - t[0]) * (w.hx - t[0]) + (w.hy - t[1]) * (w.hy - t[1]);
              if (d < bestD) { bestD = d; best = w; }
            }
          }
        }
      }
      if (!best) { st.dropped++; continue; }
      best.on = true; best.tx = t[0]; best.ty = t[1]; best.accent = t[2];
      best.delay = 0.14 * ((t[0] - st.x) / Math.max(1, st.w)) + rnd(0, 0.04);
    }
  }

  function setLayout(st) {
    var def = LAYOUTS[st.idx], raw = [];
    // One target per sub-grid cell, in this stage's own units, so the layout
    // never asks for more dots than the patch of grid under it can supply.
    var unit = st.w / 100;
    STEP  = 6.4 / unit;                 // outlines
    STEPF = 10.2 / unit;                // fills
    def[1](raw);
    var ux = st.w / 100, uy = st.h / 60, pts = [];
    for (var k = 0; k < raw.length; k++)
      pts.push([st.x + raw[k][0] * ux, st.y + raw[k][1] * uy, raw[k][2]]);
    // More points than particles would simply go unbuilt, and the ones left
    // out would all be from the same corner, so thin them evenly instead.
    if (pts.length > st.mine.length) {
      var keep = st.mine.length / pts.length, thinned = [], acc = 0;
      for (var m = 0; m < pts.length; m++) { acc += keep; if (acc >= 1) { acc -= 1; thinned.push(pts[m]); } }
      pts = thinned;
    }
    assign(st, pts);
  }

  // ---------- the cycle ----------------------------------------------------

  // The cycle is the same length as before, but almost all of it is now hold.
  // What read as a gap in the row was the slot sitting under half-built: the
  // old gather ran 2.1s, the old exit 1.4s, and the stagger alone spread the
  // dots over half a second at each end. Forming and clearing are both quick
  // now and the panel is only briefly short of itself.
  // A desktop runs three of these side by side, staggered a third of a cycle
  // apart, so something is always arriving and the 7.3s each one holds for
  // never reads as a wait. A phone shows one, and that same hold is 7.3
  // seconds of a single component sitting perfectly still. The hold alone is
  // shortened there; the gather and the release are the part worth watching
  // and keep their timing exactly.
  var HOLD_WIDE = 7.3, HOLD_NARROW = 3.1;
  var SEQ, CYCLE;
  function tuneCycle() {
    var hold = (W && W < 760) ? HOLD_NARROW : HOLD_WIDE;
    SEQ = [['gather', 0.85], ['hold', hold], ['release', 0.55]];
    CYCLE = 0.85 + hold + 0.55;
  }
  tuneCycle();

  // Each panel starts a third of a cycle behind the last, so they change one
  // at a time rather than all together.
  function setCycle(st, offset) {
    var t = offset % CYCLE;
    for (var i = 0; i < SEQ.length; i++) {
      if (t < SEQ[i][1]) { st.phase = SEQ[i][0]; st.clock = t; return; }
      t -= SEQ[i][1];
    }
    st.phase = 'gather'; st.clock = 0;
  }

  function spanOf(st) {
    for (var i = 0; i < SEQ.length; i++) if (SEQ[i][0] === st.phase) return SEQ[i][1];
    return 1;
  }

  // The next layout none of the others is showing, so the trio never doubles
  // up on itself.
  function nextIdx(st) {
    for (var n = 1; n <= LAYOUTS.length; n++) {
      var cand = (st.idx + n) % LAYOUTS.length, taken = false;
      for (var i = 0; i < stages.length; i++)
        if (stages[i] !== st && stages[i].idx === cand) taken = true;
      if (!taken) return cand;
    }
    return st.idx;
  }

  function step(dt) {
    for (var i = 0; i < stages.length; i++) {
      var st = stages[i];
      st.clock += dt;
      if (st.clock < spanOf(st)) continue;
      st.clock = 0;
      if (st.phase === 'gather') st.phase = 'hold';
      else if (st.phase === 'hold') st.phase = 'release';
      else { st.phase = 'gather'; st.idx = nextIdx(st); setLayout(st); }
    }
  }

  function ease(u) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }

  // A ring that runs out from the click, swelling each dot of the field as it
  // passes. Only the cells in the ring's own annulus are visited: walking the
  // whole grid would be ten thousand cells a frame for a line.
  function drawRipples(now, dt) {
    for (var i = ripples.length - 1; i >= 0; i--) {
      var rp = ripples[i];
      var age = (now - rp.t0) / 1000;
      if (age > RIPPLE_LIFE) { ripples.splice(i, 1); continue; }
      var rad = age * RIPPLE_SPEED, fade = 1 - age / RIPPLE_LIFE;
      var outer = rad + BAND, inner = Math.max(0, rad - BAND);
      var first = CELL / 2 + Math.max(0, Math.ceil((rp.y - outer - CELL / 2) / CELL)) * CELL;
      for (var y = first; y < Math.min(H, rp.y + outer); y += CELL) {
        var dy = y - rp.y;
        var o2 = outer * outer - dy * dy;
        if (o2 <= 0) continue;
        var ox = Math.sqrt(o2);
        var i2 = inner * inner - dy * dy;
        var ix = i2 > 0 ? Math.sqrt(i2) : -1;
        if (ix < 0) rippleSpan(y, rp, rp.x - ox, rp.x + ox, rad, fade);
        else { rippleSpan(y, rp, rp.x - ox, rp.x - ix, rad, fade);
               rippleSpan(y, rp, rp.x + ix, rp.x + ox, rad, fade); }
      }
    }
    // and the ring gives the layouts a shove as it goes through them
    if (ripples.length) {
      for (var k = 0; k < parts.length; k++) {
        var p2 = parts[k];
        if (!p2.on) continue;
        for (var j = 0; j < ripples.length; j++) {
          var r2 = ripples[j];
          var a2 = (now - r2.t0) / 1000;
          var rd = a2 * RIPPLE_SPEED;
          var ddx = p2.tx - r2.x, ddy = p2.ty - r2.y;
          var dist = Math.hypot(ddx, ddy);
          var off = Math.abs(dist - rd);
          if (off > BAND) continue;
          var str = (1 - off / BAND) * (1 - a2 / RIPPLE_LIFE) * 900 * dt;
          p2.vx += (ddx / (dist || 1)) * str;
          p2.vy += (ddy / (dist || 1)) * str;
        }
      }
    }
  }

  function rippleSpan(y, rp, xa, xb, rad, fade) {
    var first = CELL / 2 + Math.max(0, Math.ceil((xa - CELL / 2) / CELL)) * CELL;
    for (var x = first; x <= xb && x < W; x += CELL) {
      if (stageAt(x, y) >= 0) continue;            // the panels have their own dots
      var d = Math.abs(Math.hypot(x - rp.x, y - rp.y) - rad);
      if (d > BAND) continue;
      var str = (1 - d / BAND) * fade;
      if (str <= 0.05) continue;
      var sz = DOT + str * 2.4;
      var o = (DOT - sz) / 2;
      sx.fillStyle = 'rgba(' + PINK + ',' + (str * 0.72).toFixed(3) + ')';
      sx.fillRect(x - DOT / 2 + o, y - DOT / 2 + o, sz, sz);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000) || 0.016;
    last = now;
    if (running) { step(dt); stepOrbs(dt); }
    mouse.speed *= Math.pow(0.05, dt);

    sx.setTransform(DPR, 0, 0, DPR, 0, 0);
    sx.clearRect(0, 0, W, H);
    sx.globalAlpha = 1;
    drawRipples(now, dt);

    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], st = stages[p.st];

      if (running) {
        // Only the dots this layout actually uses. Without the first test
        // every dot in the panel thickened on cue, target or no target, and
        // the whole patch pulsed dark around the thing being built.
        var want = 0;
        if (!p.on) want = 0;
        else if (st.phase === 'gather') want = st.clock > p.delay ? 1 : 0;
        else if (st.phase === 'hold') want = 1;
        else want = st.clock > (0.14 - p.delay * 0.5) ? 0 : 1;
        var k = Math.min(1, dt * (st.phase === 'release' ? 5 : 6.5));
        p.t += (want - p.t) * k;
      }

      var u = p.t;
      var e = ease(Math.max(0, Math.min(1, u)));
      var bx = p.hx + (p.tx - p.hx) * e, by = p.hy + (p.ty - p.hy) * e;

      // The pointer destabilises what it passes over: each dot is shoved away
      // from it and sideways by a little of its own, then pulled back to
      // where it belongs by a spring that is loose enough to settle rather
      // than snap. Only the dots that are part of a layout: the field around
      // them holds still, or the whole page would wobble.
      if (p.on) {
        if (mouse.on) {
          var mdx = bx + p.ox - mouse.x, mdy = by + p.oy - mouse.y;
          var md = Math.hypot(mdx, mdy);
          if (md < REACH) {
            var f = 1 - md / REACH;
            var shove = f * f * (2100 + mouse.speed * 1.0) * dt;
            var ang = Math.atan2(mdy, mdx) + rnd(-0.9, 0.9);
            p.vx += Math.cos(ang) * shove;
            p.vy += Math.sin(ang) * shove;
          }
        }
        // A loose spring, not a stiff one. The furthest an impulse can throw
        // a mass on a spring is its velocity over the square root of the
        // stiffness, so at 58 the dots barely left their places however hard
        // they were pushed.
        p.vx += -p.ox * 34 * dt;
        p.vy += -p.oy * 34 * dt;
        var damp = Math.pow(0.1, dt);
        p.vx *= damp; p.vy *= damp;
        p.ox += p.vx * dt; p.oy += p.vy * dt;
      }

      var x = bx + p.ox, y = by + p.oy;

      // A dot that has been knocked out of place loses a little of itself
      // until it finds it again.
      var lost = Math.min(0.42, Math.hypot(p.ox, p.oy) / 90);
      var rest = p.field ? 0.095 : 0;
      sx.globalAlpha = (rest * (1 - u) + 0.8 * u) * (1 - lost);
      if (sx.globalAlpha < 0.004) continue;
      // A dot in a layout takes the site's own grey rather than the midnight
      // ink; the resting lattice keeps the ink, and at that alpha the swap
      // happens while the dot is still invisible.
      sx.fillStyle = 'rgb(' + (p.on ? ACCENTS[p.accent] : INK) + ')';
      var r = 1 + 1.2 * u * (1 - lost * 0.6);
      sx.beginPath();
      sx.arc(x, y, r, 0, TAU);
      sx.fill();
    }
    sx.globalAlpha = 1;
  }
  var last = 0;

  // ---------- input, size, pause -------------------------------------------

  var REACH = 150, lastMove = 0;
  // The disturbance is off on a phone outright, not only for pointers the
  // browser labels touch: there is no hand hovering over a phone, every
  // pointer that crosses the hero is mid-scroll, and a browser that labels
  // its own events differently should not get a vote. Taps still ripple.
  var handheld = window.matchMedia('(max-width: 760px), (pointer: coarse)');

  hero.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch' || handheld.matches) return;
    var r = hero.getBoundingClientRect();
    var nx = e.clientX - r.left, ny = e.clientY - r.top;
    var now = performance.now(), gap = Math.max(8, now - lastMove);
    lastMove = now;
    if (mouse.on) {
      var sp = Math.hypot(nx - mouse.x, ny - mouse.y) / gap * 1000;
      mouse.speed = Math.max(mouse.speed * 0.5, Math.min(2400, sp));
    }
    mouse.x = nx; mouse.y = ny; mouse.on = true;
  });
  hero.addEventListener('pointerleave', function () { mouse.on = false; });

  // A mouse ripples the moment it goes down. A finger has to prove it meant
  // it: a scroll starts with a pointerdown too, so a touch ripple waits for a
  // lift that came quickly and hardly moved.
  function ripple(x, y) {
    var r = hero.getBoundingClientRect();
    ripples.push({ x: x - r.left, y: y - r.top, t0: performance.now() });
    if (ripples.length > 5) ripples.shift();
  }
  var tapAt = null;
  hero.addEventListener('pointerdown', function (e) {
    if (e.target.closest('a, button')) return;
    if (e.pointerType === 'touch') {
      tapAt = { x: e.clientX, y: e.clientY, t: performance.now() };
      return;
    }
    ripple(e.clientX, e.clientY);
  });
  hero.addEventListener('pointerup', function (e) {
    if (e.pointerType !== 'touch' || !tapAt) return;
    if (Math.hypot(e.clientX - tapAt.x, e.clientY - tapAt.y) < 12 &&
        performance.now() - tapAt.t < 500) ripple(e.clientX, e.clientY);
    tapAt = null;
  });
  hero.addEventListener('pointercancel', function () { tapAt = null; });

  // ---------- the orbs -----------------------------------------------------
  // The circles behind the words. They are DOM, not canvas, so they stay
  // crisp at any size and cost nothing to draw; all that happens here is one
  // transform each per frame.
  var orbs = [];

  function measureOrbs() {
    var hb = hero.getBoundingClientRect();
    orbs = [];
    var els = hero.querySelectorAll('.hero26__orbs .orb');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var cs = getComputedStyle(el);
      if (cs.display === 'none') continue;          // the ones a phone hides
      var r = el.getBoundingClientRect();
      orbs.push({
        el: el,
        // measured with the orb at rest, so a push never moves the target it
        // is pushed away from
        cx: r.left - hb.left + r.width / 2,
        cy: r.top - hb.top + r.height / 2,
        rad: r.width / 2,
        ox: 0, oy: 0, vx: 0, vy: 0
      });
    }
  }

  function stepOrbs(dt) {
    for (var i = 0; i < orbs.length; i++) {
      var o = orbs[i];

      // Where this orb would like to be. Pushing with a force and letting the
      // spring fight it gives a displacement of force over stiffness, which
      // is a few pixels and reads as nothing; springing toward a stated
      // offset puts the distance under direct control and still bounces, at
      // both ends of the journey.
      var wx = 0, wy = 0;
      if (mouse.on) {
        // Reach scales with the orb: a 360px circle should answer from
        // further off than a 30px one, or the big ones feel inert.
        var reach = o.rad + 150;
        var dx = o.cx - mouse.x, dy = o.cy - mouse.y;
        var d = Math.hypot(dx, dy);
        if (d < reach && d > 0.01) {
          var f = 1 - d / reach;
          // How far it travels. In absolute pixels the big ones move
          // further, because a 36px shift on a 360px circle is invisible
          // otherwise; as a fraction of themselves they move far less, which
          // is what reads as weight. A small orb shifts most of its own
          // width, a large one a tenth of it.
          var most = 20 + o.rad * 0.09;
          var m = most * f * f;
          wx = dx / d * m; wy = dy / d * m;
        }
      }

      // Stiff, and damped well under critical: it overshoots once and
      // settles rather than creeping into place. That overshoot is the
      // bounce, and it happens on the way out and on the way back.
      o.vx += (wx - o.ox) * 150 * dt;
      o.vy += (wy - o.oy) * 150 * dt;
      var damp = Math.pow(0.012, dt);
      o.vx *= damp; o.vy *= damp;
      o.ox += o.vx * dt; o.oy += o.vy * dt;

      o.el.style.transform =
        'translate3d(' + o.ox.toFixed(2) + 'px,' + o.oy.toFixed(2) + 'px,0)';
    }
  }

  // A phone fires resize every time its address bar slides away, and the
  // hero is sized in svh, which that bar does not touch: the box measures the
  // same before and after. Rebuilding on it emptied both canvases and started
  // all three components gathering again, which is what read as the hero
  // resetting on every scroll.
  var lastW = -1, lastH = -1, lastDPR = -1;
  function resize(force) {
    var w = hero.clientWidth, h = hero.clientHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (force !== true && w === lastW && h === lastH && dpr === lastDPR) return;
    lastW = w; lastH = h; lastDPR = dpr;
    W = w; H = h; DPR = dpr;
    [fieldC, stageC].forEach(function (cv) {
      cv.width = Math.floor(W * DPR); cv.height = Math.floor(H * DPR);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
    });

    // Each stage takes its slot's place, measured off the laid-out page. A
    // slot the media query has hidden has no box, so it simply drops out.
    var hb = hero.getBoundingClientRect();
    var slots = document.querySelectorAll('#hero26 .trio .slot');
    var keep = [], i;
    for (i = 0; i < slots.length; i++) {
      var sb = slots[i].getBoundingClientRect();
      if (sb.width < 40 || sb.height < 40) continue;
      var avail = Math.max(90, sb.height);
      var sw = sb.width, sh = sw * 0.6;
      if (sh > avail) { sh = avail; sw = sh / 0.6; }
      var old = stages[keep.length];
      keep.push({
        x: sb.left - hb.left + (sb.width - sw) / 2,
        y: sb.top - hb.top + (avail - sh) / 2,
        w: sw, h: sh, mine: [],
        idx: old ? old.idx : keep.length % LAYOUTS.length,
        phase: 'gather', clock: 0
      });
    }
    stages = keep;
    for (i = 0; i < stages.length; i++) setCycle(stages[i], i * (CYCLE / 3));

    tuneCycle();
    measureOrbs();
    paintField();
    buildParts();
    for (i = 0; i < stages.length; i++) setLayout(stages[i]);
    if (reduced.matches)
      for (i = 0; i < parts.length; i++) parts[i].t = 1;
  }

  // There is no pause control on this hero. The system setting still stops
  // it: prefers-reduced-motion holds every component where it stands.
  reduced.addEventListener('change', function (e) { running = !e.matches; });

  var rt;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(resize, 150); });

  window.landing = {
    get parts() { return parts; }, get stages() { return stages; },
    get showing() { return stages.map(function (s2) { return LAYOUTS[s2.idx][0] + ':' + s2.phase; }); },
    get ripples() { return ripples; }, get orbs() { return orbs; },
    rebuild: function () { resize(true); }
  };

  resize();
  requestAnimationFrame(frame);
})();
