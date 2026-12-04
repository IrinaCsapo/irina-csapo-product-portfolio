/* The About hero portrait: a photograph read as a grid of dots that comes
   apart under the pointer and finds its way back.

   This is the engine from the sandbox at /test/hero-about-portrait/, which
   stays as the place to try changes. The sandbox has a panel of dials on
   ?tune; this file has the numbers she settled on and no panel. If she tunes
   the sandbox again, only the D block below needs to follow.

   The physics are not an impression of the landing hero, they are its
   numbers, lifted from assets/js/hero-landing.js: a shove of f*f*(shove +
   speed)*dt at a random angle, a loose spring, 0.1^dt of damping, and a cell
   that fades as it is carried away from where it belongs.

   The portrait is sampled from two maps built offline from the photograph.
   The ink map drives density and carries a deliberately steep curve: its
   white point sits just under the darkest the studio sweep reaches, so the
   background holds no dots at all, and its black point is well above zero,
   which spends the whole range on her face rather than on her black top.
   The tint map carries colour only and keeps a gentle curve.

   Namespaced throughout, because the Webflow stylesheet has hundreds of
   rules on .hero and would otherwise reach straight into this. */
(function () {
  "use strict";

  var box = document.getElementById('aboutPortrait');
  if (!box) return;
  var cv = document.getElementById('aboutPortraitCv');
  if (!cv || !cv.getContext) return;
  var ctx = cv.getContext('2d');

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  var TAU = Math.PI * 2;

  // ---------- the dials, as she set them ----------------------------------
  var D = {
    src: 'tall', shape: 'square', mode: 'dots', ramp: 1, col: 'sweep',
    sat: 2.6, bloom: true,
    cols: 220, aspect: 1.0, floor: 0, gamma: 0.75,
    reach: 320, shove: 500, spring: 120, fade: 0.18,
    stat: 0.5, flow: 1.0, scan: false, screen: 1.0,
    ripple: true, drift: false
  };

  var RAMPS = [
    ' .:-=+*#%@',
    ' .\'`^",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$',
    ' ..iicc,,rrss',
    ' 0101'
  ];

  // Resolved from this file's own address rather than the page's, so the
  // script works from /about/ and from the sandbox two levels down without
  // either of them knowing how deep the other is.
  var here = (document.currentScript && document.currentScript.src) || '';
  var IMG = here ? here.replace(/[^/]*$/, '') + '../images/about/'
                 : '/assets/images/about/';

  var SOURCES = {
    square: { ink: IMG + 'irina-ink-square.webp', tint: IMG + 'irina-tint-square.webp' },
    tall:   { ink: IMG + 'irina-ink-tall.webp',   tint: IMG + 'irina-tint-tall.webp' }
  };

  var INK = [0, 6, 69], PINK = [255, 0, 145], BLUE = [75, 107, 245],
      VIOLET = [107, 61, 242], SKY = [123, 140, 255], ROSE = [255, 77, 174];
  var ACCENTS = [INK, PINK, BLUE, VIOLET, SKY, ROSE];
  // The screen she sits on, when the disc is filled. Deliberately outside
  // every palette: it has to be quiet or it competes with her.
  var SCREEN = [168, 172, 206];

  // ---------- state -------------------------------------------------------

  var W = 0, H = 0, DPR = 1;
  var cells = [], cols = 0, rows = 0, stepX = 0, stepY = 0;
  var fontPx = 10;
  var MONO = 'ui-monospace,Menlo,Consolas,monospace';
  var fontCss = '';
  var mouse = { x: -9999, y: -9999, on: false, speed: 0 };
  var ripples = [], RIPPLE_LIFE = 1.45, RIPPLE_SPEED = 620, BAND = 32;
  // A click sends a short train of rings rather than one, the way a dropped
  // stone does. They start about a tenth of a second apart and each leaves
  // less behind it than the one before, so the burst reads as a single event
  // with a tail rather than as three separate clicks.
  var RIPPLE_RINGS = 3, RIPPLE_STAGGER = 110, RIPPLE_MAX = 18;
  // Wall clock, not accumulated dt: dt is clamped so the physics cannot
  // explode after a stall, and feeding that clamped value into the entrance
  // made a slow device take four seconds to assemble her instead of one.
  var ENTRANCE_MS = 1150;
  // How many cells the frame can afford, whatever the box size and the
  // dial between them ask for. See resize().
  var CELL_BUDGET = 32000;
  var entrance = 0, entering = true, entranceT0 = 0;
  var sampled = null, loaded = {}, pendingKey = '';
  var running = false, raf = 0;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function ease(u) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // ---------- sampling ----------------------------------------------------
  // The grid is read by drawing the source into a canvas of exactly cols by
  // rows, which hands the box filtering to the browser's own downscaler. Each
  // cell is then the average of everything under it rather than one pixel
  // plucked from the middle, which is what made thin strands of hair flicker
  // in and out as the cell size changed.

  function load(url) {
    if (loaded[url]) return Promise.resolve(loaded[url]);
    return new Promise(function (res, rej) {
      var im = new Image();
      im.onload = function () { loaded[url] = im; res(im); };
      im.onerror = function () { rej(new Error('could not load ' + url)); };
      im.src = url;
    });
  }

  function sample() {
    var s = SOURCES[D.src];
    var key = D.src + ':' + cols + 'x' + rows;
    // The key is the column count, which is the same at every box width, so
    // the early return still has to replace the cell positions: they depend
    // on the box and the image does not.
    if (sampled && sampled.key === key) { build(); return; }
    pendingKey = key;
    Promise.all([load(s.ink), load(s.tint)]).then(function (ims) {
      if (pendingKey !== key) return;          // a newer request overtook this
      var out = { key: key, cols: cols, rows: rows };
      var c = document.createElement('canvas');
      c.width = cols; c.height = rows;
      var g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      ['ink', 'tint'].forEach(function (which, i) {
        g.clearRect(0, 0, cols, rows);
        g.drawImage(ims[i], 0, 0, cols, rows);
        out[which] = g.getImageData(0, 0, cols, rows).data;
      });
      sampled = out;
      build();
    })['catch'](function () { /* no portrait rather than a broken page */ });
  }

  // ---------- the grid ----------------------------------------------------

  function build() {
    if (!sampled || sampled.cols !== cols || sampled.rows !== rows) return;
    var ink = sampled.ink, tint = sampled.tint;
    cells = [];
    var cx = W / 2, cy = H / 2;
    var maxR = Math.hypot(cx, cy) || 1;
    var radius = Math.min(W, H) / 2 * 0.985;

    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var i = (r * cols + c) * 4;
        // The map is white page, dark ink, so density is what is missing.
        var lum = (ink[i] * 0.2126 + ink[i + 1] * 0.7152 + ink[i + 2] * 0.0722) / 255;
        var d = 1 - lum;

        var hx = stepX * (c + 0.5), hy = stepY * (r + 0.5);

        // A circle, when it is asked for, is cut here by where a cell
        // belongs, not with a CSS border-radius: a clip would swallow every
        // cell the moment the pointer knocked it past the rim, and the
        // scattering is the whole point.
        var rim = 1, disc = false;
        if (D.shape === 'circle') {
          var t = Math.hypot(hx - cx, hy - cy) / radius;
          if (t >= 1) continue;
          if (t > 0.92) { var q = 1 - (t - 0.92) / 0.08; rim = q * q * (3 - 2 * q); }
          disc = true;
        }

        // The cells the portrait does not reach become the screen she is on,
        // carrying only enough density for the lightest mark.
        var bg = false;
        if (d <= D.floor) {
          if (!disc || D.screen <= 0) continue;
          bg = true;
          d = rnd(0.07, 0.09 + 0.10 * D.screen);
        } else {
          d = Math.pow(clamp((d - D.floor) / (1 - D.floor), 0, 1), D.gamma);
        }

        // The entrance throws every cell out along the line from the centre,
        // further the further out it already is, so she assembles from the
        // middle outwards instead of swarming in from nowhere.
        var a = Math.atan2(hy - cy, hx - cx) + rnd(-0.5, 0.5);
        var reachOut = (Math.hypot(hx - cx, hy - cy) / maxR) * 0.55 + 0.45;

        cells.push({
          hx: hx, hy: hy,
          sx: hx + Math.cos(a) * maxR * reachOut * rnd(0.7, 1.5),
          sy: hy + Math.sin(a) * maxR * reachOut * rnd(0.7, 1.5),
          d: d, bg: bg, rim: rim * (bg ? 0.22 + 0.3 * D.screen : 1),
          r: tint[i], g: tint[i + 1], b: tint[i + 2],
          accent: (Math.random() * ACCENTS.length) | 0,
          ox: 0, oy: 0, vx: 0, vy: 0,
          delay: rnd(0, 0.42),
          ph: rnd(0, TAU),
          jt: 0, jo: 0, jf: 1,
          t: -1
        });
      }
    }
    recolour();
  }

  // ---------- layout ------------------------------------------------------

  function resize() {
    var r = box.getBoundingClientRect();
    if (!r.width) return;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);

    // The dial is columns, not pixels, so the portrait holds steady at any
    // width... but there is a floor under the cell, and it depends on what
    // is being drawn. The floor was only ever there to protect characters:
    // a glyph below about five pixels is a smudge. A dot is a filled circle
    // and is still a dot at two, so holding the dot modes to a character's
    // floor was throwing away more than half the resolution the dial asks
    // for. The dial is a ceiling; the box still has the last word.
    var minCell = (D.mode === 'ascii' || D.mode === 'mixed') ? 5.5 : 2.2;
    // And a ceiling on the total, which is the one that actually protects
    // the frame. Measured on this page: 64,460 dots drawn as arcs cost
    // 15.5ms a frame, which is the whole of a 60fps budget before any of
    // the physics has run. The column dial and the cell floor between them
    // say nothing about how many cells that comes to, because the count
    // goes up with the square of the columns, so the budget is expressed as
    // a count and the columns are solved back out of it:
    //   cells = cols * rows,  rows = H * cols / (W * aspect)
    //   => cols = sqrt(budget * W * aspect / H)
    var byBudget = Math.floor(Math.sqrt(CELL_BUDGET * W * D.aspect / (H || 1)));
    cols = Math.max(8, Math.min(Math.round(D.cols), Math.floor(W / minCell), byBudget));
    stepX = W / cols;
    rows = Math.max(4, Math.round(H / (stepX * D.aspect)));
    stepY = H / rows;

    // Size a glyph so one character's advance is one column wide. Measured
    // rather than assumed: monospace faces differ, and guessing at 0.6em
    // left a gap between every column.
    ctx.font = '700 100px ' + MONO;
    var adv = ctx.measureText('M').width || 60;
    fontPx = stepX * (100 / adv);
    fontCss = '700 ' + fontPx.toFixed(2) + 'px ' + MONO;

    sample();
  }

  // ---------- colour ------------------------------------------------------

  function mix(a, b, t) {
    return [Math.round(a[0] + (b[0] - a[0]) * t),
            Math.round(a[1] + (b[1] - a[1]) * t),
            Math.round(a[2] + (b[2] - a[2]) * t)];
  }

  // Push a colour away from its own brightness. Her skin and hair are muted
  // in the photograph, which is true to life and dull on a page.
  function saturate(c, k) {
    var l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
    return [clamp(Math.round(l + (c[0] - l) * k), 0, 255),
            clamp(Math.round(l + (c[1] - l) * k), 0, 255),
            clamp(Math.round(l + (c[2] - l) * k), 0, 255)];
  }

  // Each gradient is written as a loop so the ramp can be rotated through it
  // without a seam where the last stop meets the first. The out-and-back
  // lists do that by being palindromes: the first half of each is exactly
  // the gradient it replaces, which is why the resting look is unchanged
  // when the travel dial is at zero.
  var LOOPS = {
    duotone: { stops: [ROSE, VIOLET, INK, VIOLET], scale: 0.5 },
    sweep:   { stops: [PINK, VIOLET, BLUE, SKY, BLUE, VIOLET], scale: 0.5 },
    halo:    { stops: [PINK, VIOLET, BLUE, SKY, ROSE], scale: 1 }
  };

  function loopAt(stops, u) {
    u = ((u % 1) + 1) % 1;
    var n = stops.length, x = u * n, i = Math.floor(x);
    return mix(stops[i % n], stops[(i + 1) % n], x - i);
  }

  // Sixty-four colours is finer than the eye can follow on marks this small,
  // and it means a travelling ramp costs sixty-four string builds a frame
  // rather than one per cell per frame, which at 8,000 cells was 480,000.
  var LUTN = [], LUTS = [], LUT_N = 64;
  function buildLUT(phase) {
    var m = LOOPS[D.col];
    if (!m) return null;
    for (var i = 0; i < LUT_N; i++) {
      var c = loopAt(m.stops, i / LUT_N + phase);
      LUTN[i] = c;
      LUTS[i] = 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
    }
    return m;
  }

  // A cell's resting colour never changes while it is being drawn, so it is
  // worked out once and kept both as numbers, for mixing, and as a string,
  // for the common case of a cell sitting still.
  function recolour() {
    var cx = W / 2, cy = H / 2;
    for (var i = 0; i < cells.length; i++) {
      var p = cells[i], c;
      p.t = -1;
      if (p.bg) { p.c = SCREEN; p.css = 'rgb(168,172,206)'; continue; }
      switch (D.col) {
        case 'photo':  c = [p.r, p.g, p.b]; break;
        case 'photo2': c = saturate([p.r, p.g, p.b], D.sat); break;
        case 'accent': c = ACCENTS[p.accent]; break;
        case 'duotone': p.t = p.d; break;
        case 'sweep':   p.t = p.hx / (W || 1); break;
        case 'halo':    p.t = (Math.atan2(p.hy - cy, p.hx - cx) / TAU + 1) % 1; break;
        default:        c = INK;
      }
      if (p.t >= 0) {
        var m = LOOPS[D.col];
        c = loopAt(m.stops, p.t * m.scale);
      }
      p.c = c;
      p.css = 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
    }
  }

  // ---------- drawing -----------------------------------------------------

  var last = 0;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000) || 0.016;
    last = now;

    var still = reduced.matches;
    if (!still) {
      mouse.speed *= Math.pow(0.05, dt);
      if (entering) {
        if (!entranceT0) entranceT0 = now;
        entrance = (now - entranceT0) / ENTRANCE_MS;
        if (entrance >= 1) { entrance = 1; entering = false; }
      }
    } else { entrance = 1; entering = false; }

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);

    var ramp = RAMPS[D.ramp], rn = ramp.length - 1;
    var glyph = D.mode === 'ascii' || D.mode === 'mixed';

    // The static. Every cell holds its own clock, so they do not all flinch
    // on the same frame, which would read as a strobe rather than as noise.
    var stat = still ? 0 : D.stat;

    // The rolling band, the thing a mistuned set does.
    var band = 0, scanY = -1e9;
    if (D.scan && !still) {
      band = Math.max(26, H * 0.13);
      scanY = ((now % 6000) / 6000) * (H + band * 2) - band;
    }

    var lut = (!still && D.flow > 0) ? buildLUT((now / 1000) * D.flow * 0.25) : null;
    if (glyph) {
      ctx.font = fontCss;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
    }
    var minStep = Math.min(stepX, stepY);
    var squareDots = (minStep * 0.5) < 1.6;

    for (var i = 0; i < cells.length; i++) {
      var p = cells[i];

      // the entrance: each cell starts its own run a little after the last
      var u = still ? 1 : clamp((entrance - p.delay) / (1 - 0.42), 0, 1);
      var e = ease(u);
      var bx = p.sx + (p.hx - p.sx) * e, by = p.sy + (p.hy - p.sy) * e;

      if (!still) {
        if (mouse.on) {
          var mdx = bx + p.ox - mouse.x, mdy = by + p.oy - mouse.y;
          var md = Math.hypot(mdx, mdy);
          if (md < D.reach) {
            var f = 1 - md / D.reach;
            var sh = f * f * (D.shove + mouse.speed) * dt;
            var ang = Math.atan2(mdy, mdx) + rnd(-0.9, 0.9);
            p.vx += Math.cos(ang) * sh;
            p.vy += Math.sin(ang) * sh;
          }
        }
        for (var j = 0; j < ripples.length; j++) {
          var rp = ripples[j];
          var age = (now - rp.t0) / 1000;
          if (age < 0) continue;            // a later ring of the same burst
          var rad = age * RIPPLE_SPEED;
          var ddx = p.hx - rp.x, ddy = p.hy - rp.y;
          var dist = Math.hypot(ddx, ddy);
          var off = Math.abs(dist - rad);
          if (off > BAND) continue;
          var str = (1 - off / BAND) * (1 - age / RIPPLE_LIFE) * 900 *
                    (rp.gain || 1) * dt;
          p.vx += (ddx / (dist || 1)) * str;
          p.vy += (ddy / (dist || 1)) * str;
        }
        p.vx += -p.ox * D.spring * dt;
        p.vy += -p.oy * D.spring * dt;
        var damp = Math.pow(0.1, dt);
        p.vx *= damp; p.vy *= damp;
        p.ox += p.vx * dt; p.oy += p.vy * dt;
      }

      var x = bx + p.ox, y = by + p.oy;
      if (D.drift && !still) {
        var br = 0.5 + p.d * 0.9;
        x += Math.cos(now / 1900 + p.ph) * br;
        y += Math.sin(now / 2300 + p.ph) * br;
      }

      // How hard the band is on this cell: squared, so it has a core rather
      // than a flat wash. Measured against the home row, not the drawn one.
      var sb = 0;
      if (band) {
        sb = 1 - Math.abs(p.hy - scanY) / band;
        sb = sb > 0 ? sb * sb : 0;
        if (sb > 0) x += Math.sin(now / 26 + p.hy * 0.35) * stepX * 1.3 * sb;
      }

      if (stat > 0 || sb > 0) {
        var loud = Math.min(1, stat + sb * 0.9);
        if (now >= p.jt) {
          // Only a share of the cells are off at any moment, and the dial is
          // that share. Giving every cell an offset at once is not static: it
          // is a constant error in the tone, and it smears her face.
          if (Math.random() < loud) {
            var mag = 1 + ((Math.random() * loud * 3) | 0);
            p.jo = Math.random() < 0.5 ? -mag : mag;
            p.jf = 1 - Math.random() * 0.55 * loud;
          } else { p.jo = 0; p.jf = 1; }
          p.jt = now + rnd(45, 45 + 700 * (1 - loud));
        }
      } else if (p.jo || p.jf !== 1) { p.jo = 0; p.jf = 1; }

      var lost = Math.min(D.fade, Math.hypot(p.ox, p.oy) / 90);
      var asDot = D.mode === 'dots' || (D.mode === 'mixed' && p.d < 0.5);

      // A glyph and a block already carry their own tone: a '.' is light and
      // an '@' is dark. Dimming them by density as well applies the tone
      // twice. Only a dot needs the alpha, because every dot is the same ink.
      var alpha = (asDot ? 0.25 + 0.75 * p.d : 1) * u * (1 - lost) * p.rim * p.jf;
      if (sb > 0) alpha = Math.min(1, alpha * (1 + sb * 0.45));
      if (alpha < 0.012) continue;

      ctx.globalAlpha = alpha;
      // Colour blooms where she has been touched: a cell knocked out of
      // place warms toward pink and cools back as it settles. Only the
      // displaced cells pay for a fresh string.
      var li = -1;
      if (lut && p.t >= 0) {
        li = Math.round((p.t * lut.scale + sb * 0.17) * LUT_N) & (LUT_N - 1);
      }
      if (D.bloom && lost > 0.02) {
        var base = li >= 0 ? LUTN[li] : p.c;
        ctx.fillStyle = 'rgb(' + mix(base, PINK, Math.min(1, lost / (D.fade || 1)) * 0.9).join(',') + ')';
      } else {
        ctx.fillStyle = li >= 0 ? LUTS[li] : p.css;
      }

      if (asDot) {
        var rr = (minStep * 0.5) * (0.28 + 0.72 * p.d) * (1 - lost * 0.5);
        // A square, once the dot is small enough that nobody can tell. At
        // these sizes the largest dot is under three device pixels, where a
        // circle and a square are the same handful of pixels, and the arc
        // costs 2.3 times as much: 15.5ms against 6.7ms for 64,000 of them.
        // The decision is made once a frame from the cell size, not per
        // cell, so a portrait is never half one and half the other.
        if (squareDots) {
          ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
        } else {
          ctx.beginPath();
          ctx.arc(x, y, rr, 0, TAU);
          ctx.fill();
        }
      } else if (D.mode === 'blocks') {
        var bw = stepX * (0.38 + 0.62 * p.d) * (1 - lost * 0.4);
        var bh = stepY * (0.38 + 0.62 * p.d) * (1 - lost * 0.4);
        ctx.fillRect(x - bw / 2, y - bh / 2, bw, bh);
      } else {
        var gi = Math.min(rn, Math.max(0, Math.round(p.d * rn) + p.jo));
        var ch = ramp.charAt(gi);
        if (ch !== ' ') ctx.fillText(ch, x, y);
      }
    }

    ctx.globalAlpha = 1;

    // the ripple ring itself, so a click is visible even on a still cell
    for (var k = ripples.length - 1; k >= 0; k--) {
      var r2 = ripples[k];
      var a2 = (now - r2.t0) / 1000;
      if (a2 > RIPPLE_LIFE) { ripples.splice(k, 1); continue; }
      if (a2 < 0 || still) continue;
      ctx.strokeStyle = 'rgba(255,0,145,' +
        (0.26 * (1 - a2 / RIPPLE_LIFE) * (r2.gain || 1)).toFixed(3) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r2.x, r2.y, a2 * RIPPLE_SPEED, 0, TAU);
      ctx.stroke();
    }
  }

  // ---------- what the portrait reports ------------------------------------

  /* Two questions, two events.

     portrait-play answers "did they find out it is alive". It fires once per
     page view, and only after the pointer has actually travelled across the
     portrait: a single stray crossing on the way down to the text would
     otherwise count as playing with it, so it takes 120px of movement inside
     the box before it counts. A click counts immediately, because a click is
     not accidental.

     portrait-click answers "did they push it", and carries the click number
     so that the fall-off from the first to the fifth is readable.

     Umami may not be there at all - it is a third-party script, it is
     deferred, and an ad blocker will take it out entirely. None of that is
     allowed to matter to the portrait, so every call goes through here. */
  var played = false, clicks = 0, travel = 0, CLICK_CAP = 10, PLAY_PX = 120;

  function report(name, props) {
    if (!window.umami || typeof umami.track !== 'function') return;
    try { umami.track(name, props); } catch (e) {}
  }

  function play(e) {
    if (played) return;
    played = true;
    report('portrait-play', { how: (e && e.pointerType) || 'mouse' });
  }

  // ---------- input -------------------------------------------------------

  var lastMove = 0;
  box.addEventListener('pointermove', function (e) {
    var r = box.getBoundingClientRect();
    var nx = e.clientX - r.left, ny = e.clientY - r.top;
    var now = performance.now();
    if (mouse.on && now > lastMove) {
      var step = Math.hypot(nx - mouse.x, ny - mouse.y);
      var sp = step / ((now - lastMove) / 1000);
      mouse.speed = Math.max(mouse.speed * 0.5, Math.min(2400, sp));
      travel += step;
      if (travel > PLAY_PX) play(e);
    }
    lastMove = now;
    mouse.x = nx; mouse.y = ny; mouse.on = true;
  });
  box.addEventListener('pointerleave', function () { mouse.on = false; });

  box.addEventListener('pointerdown', function (e) {
    clicks++;
    // One visitor holding the mouse down is not a signal worth twenty rows
    // in the dashboard, so the count is capped. It still carries which click
    // this was, which is what shows the drop-off from the first to the
    // fifth.
    if (clicks <= CLICK_CAP) report('portrait-click', { n: clicks });
    play(e);

    if (!D.ripple) return;
    var r = box.getBoundingClientRect();
    var x = e.clientX - r.left, y = e.clientY - r.top, t0 = performance.now();
    for (var i = 0; i < RIPPLE_RINGS; i++) {
      ripples.push({ x: x, y: y, t0: t0 + i * RIPPLE_STAGGER, gain: 1 - i * 0.28 });
    }
    // Each live ring costs a pass over every cell, so a fast clicker could
    // otherwise buy themselves a stutter. Six bursts in the air at once is
    // already more than the eye separates.
    if (ripples.length > RIPPLE_MAX) ripples.splice(0, ripples.length - RIPPLE_MAX);
  });

  function replay() {
    entrance = 0; entering = true; entranceT0 = 0;
    for (var i = 0; i < cells.length; i++) {
      cells[i].ox = cells[i].oy = cells[i].vx = cells[i].vy = 0;
    }
  }

  // ---------- go ----------------------------------------------------------

  var rt;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(resize, 150);
  });

  function start() {
    if (running) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    mouse.on = false;
  }

  resize();

  // Nothing is animated while the hero is off screen. The portrait is at the
  // top of the page, so it starts straight away and stops as soon as the
  // reader has scrolled past it.
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { en.isIntersecting ? start() : stop(); });
    }, { rootMargin: '120px 0px' }).observe(box);
  } else {
    start();
  }

  // A handle for checking what it actually settled on from the console:
  // the dial asks for one column count, the cell floor and the budget each
  // cap it, and only this says which one won.
  window.aboutPortrait = {
    replay: replay,
    get dials() { return D; },
    get grid() { return { cols: cols, rows: rows, cells: cells.length }; }
  };
})();
