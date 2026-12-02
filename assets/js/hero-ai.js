/* The AI Projects hero: a watercolour meadow painted on canvas, with
   butterflies that chase each other, cross the headline and land on it.
   Built in the sandbox at /test/hero-ai-v3/, which stays as the place to try
   changes.

   Everything is namespaced: the ids carry a heroAi prefix and the CSS lives
   under .heroAi, because the Webflow stylesheet has 726 rules of its own on
   .hero and would otherwise reach straight into this. */
(function () {
  "use strict";

  // ---------- setup --------------------------------------------------------

  var hero = document.getElementById('heroAi');
  var af = document.getElementById('heroAiAscii').getContext('2d');
  var mc = document.getElementById('heroAiMeadow');
  var mx = mc.getContext('2d');
  var bc = document.getElementById('heroAiFlyers');
  var bx = bc.getContext('2d');
  var W = 0, H = 0, DPR = 1;

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  var running = !reduced.matches;

  // Every butterfly was one of two flat colours. They take a pair now, a
  // forewing and a paler hindwing, all of it from the site's own palette:
  // the pink and blue it already uses, the violet from the sparkle, and the
  // cyan, coral and amber from the gradient words on the live pages.
  var WINGS = [
    { fore: '#ff0091', hind: '#ff8ac4' },
    { fore: '#4b6bf5', hind: '#9fb4ff' },
    { fore: '#8a5cff', hind: '#c9b6ff' },
    { fore: '#27b3f2', hind: '#9fe2ff' },
    { fore: '#ff5c3d', hind: '#ffb59f' },
    { fore: '#f5a100', hind: '#ffd98f' },
    { fore: '#ff4dae', hind: '#b98cff' },
    { fore: '#5f7bf7', hind: '#7fe6cf' }
  ];

  var STEM  = ['#dfe5fb', '#d2dbf7', '#e9ddf2', '#c9d4f5'];
  // The tall ones carry a real stem, green and thick enough to be seen, and
  // a few blades are dried rather than growing.
  var GREEN = ['#8cbf63', '#79ad52', '#9ccb74', '#6f9e4a'];
  // The middle tier's stems sit between the meadow's lavender and the
  // poppies' green, so the eye has somewhere to stand between the two.
  var SAGE  = ['#b9ccb0', '#a8c3a2', '#c6d4bf', '#9dbb98'];
  var DRIED = ['#cbab83', '#bd9a70', '#d8bf9c'];
  var BLOOM = ['#ff0091', '#ff4dae', '#4b6bf5', '#7b8cff', '#ffd9ef'];

  var stems = [], flyers = [], ripples = [], perches = [], wind = 0;
  var mouse = { x: -9999, y: -9999, on: false, speed: 0 };

  function rnd(a, b) { return a + Math.random() * (b - a); }

  // ---------- the grey character field ------------------------------------
  // Static: it is a texture, so it is painted once and then left alone. The
  // ripples are drawn over it on the live canvas instead, which keeps a grid
  // of ten thousand cells off the per-frame budget.

  // A plain dot grid rather than a field of varying characters: square cells,
  // one small mark each, even weight. It reads as paper texture instead of
  // competing with the flowers.
  var CELL = 16, COLS = 0, ROWS = 0;
  var DOT = 2;                     // px, the size of each mark

  function paintField() {
    COLS = Math.ceil(W / CELL) + 1;
    ROWS = Math.ceil(H / CELL) + 1;
    af.setTransform(DPR, 0, 0, DPR, 0, 0);
    af.clearRect(0, 0, W, H);
    // .095 put the mark at #e7e7e7, which the watercolour washes swallowed
    // whole: on this page the field was barely there. .17 lands it at about
    // #d4d4d4, a texture you can see without it reading as a grid.
    af.fillStyle = 'rgba(0,0,0,.17)';    // neutral grey, not a blue tint
    var off = (CELL - DOT) / 2;
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        af.fillRect(c * CELL + off, r * CELL + off, DOT, DOT);
      }
    }
  }

  // Clicking lights the same dots along a travelling ring.
  function drawRipples(now) {
    if (!ripples.length) return;
    var off = (CELL - DOT) / 2;
    for (var i = ripples.length - 1; i >= 0; i--) {
      var p = ripples[i];
      var age = (now - p.t0) / 2100;
      if (age >= 1) { ripples.splice(i, 1); continue; }
      var radius = age * Math.max(COLS, ROWS) * 0.95;
      var fade = 1 - age, band = 2.6;
      var r0 = Math.max(0, Math.floor(p.r - radius - band));
      var r1 = Math.min(ROWS - 1, Math.ceil(p.r + radius + band));
      for (var r = r0; r <= r1; r++) {
        var dy = r - p.r;
        var inner = radius * radius - dy * dy;
        if (inner < 0) continue;
        var half = Math.sqrt(inner);
        for (var side = 0; side < 2; side++) {
          var centre = side ? p.c + half : p.c - half;
          var cs = Math.max(0, Math.floor(centre - band));
          var ce = Math.min(COLS - 1, Math.ceil(centre + band));
          for (var c = cs; c <= ce; c++) {
            var dx = c - p.c;
            var d = Math.abs(Math.sqrt(dx * dx + dy * dy) - radius);
            if (d > band) continue;
            var str = (1 - d / band) * fade;
            if (str <= 0.05) continue;
            // the dot swells a little as the ring passes through it
            var sz = DOT + str * 2.2;
            var o = (CELL - sz) / 2;
            mx.fillStyle = 'rgba(255,0,145,' + (str * 0.75).toFixed(3) + ')';
            mx.fillRect(c * CELL + o, r * CELL + o, sz, sz);
          }
        }
      }
    }
  }

  // ---------- the meadow ---------------------------------------------------

  // A meadow repeats a colour across a neighbourhood rather than shuffling it
  // flower by flower. The width is cut into drifts, each drift takes a pair,
  // and a flower usually wears its own drift's: enough to read as a drift,
  // with enough strays that it is not a stripe.
  // Watercolour, so colour comes as a set of washes rather than as one ink
  // and a heart: two or three that go over one another, plus a halo of a
  // cooler colour that is dropped in behind and only shows past the edge.
  // The mint and aqua halos are the one thing borrowed from the references;
  // they stay outside the mass, which is why they read as light rather than
  // as a second colour fighting the first.
  var WASH = [
    { w: ['#ff9ed0', '#ff5fae', '#b98cff'], halo: '#7fe6cf', stamen: '#b08a1a' },
    { w: ['#c3a8ff', '#8f6bff', '#6f8cff'], halo: '#9fe2ff', stamen: '#3e7d7a' },
    { w: ['#9ab0ff', '#5f7bf7', '#a97dff'], halo: '#aef0e0', stamen: '#b08a1a' },
    { w: ['#ff7ab8', '#ff2f99', '#ff9ed0'], halo: '#ffe0a0', stamen: '#2f6f6c' }
  ];

  // The tall poppies get their own, warmer set. The little ones keep the cool
  // palette, so the scale change carries a temperature change with it and the
  // two layers do not compete.
  var POPPY = [
    { w: ['#ffb49a', '#ff6a52', '#e23b3b'], halo: '#ffd98f', stamen: '#6f4f12', ring: '#4a2a18' },
    { w: ['#ffe3a0', '#ffc05a', '#ff8f3d'], halo: '#fff0cc', stamen: '#6a6118', ring: '#5a4a16' },
    { w: ['#ffc2d6', '#ff6f9c', '#ff2f7a'], halo: '#ffdff0', stamen: '#6a4a2a', ring: '#4a1f33' },
    { w: ['#ffd0b8', '#ff8a6a', '#ff5c3d'], halo: '#ffe8d4', stamen: '#6f5320', ring: '#52301f' }
  ];

  // A meadow repeats a colour across a neighbourhood rather than shuffling it
  // flower by flower. The width is cut into drifts, each drift takes a
  // palette, and a flower usually wears its own drift's.
  function makeDrifts() {
    var n = Math.max(2, Math.round(W / 420)), out = [], prev = -1;
    for (var i = 0; i < n; i++) {
      var k;
      do { k = (Math.random() * WASH.length) | 0; } while (k === prev && WASH.length > 1);
      out.push(k); prev = k;
    }
    return out;
  }

  function paletteFor(drifts, x) {
    var i = Math.floor((x + 30) / (W + 60) * drifts.length);
    i = Math.max(0, Math.min(drifts.length - 1, i));
    if (Math.random() < 0.78) return WASH[drifts[i]];
    return WASH[(Math.random() * WASH.length) | 0];
  }

  // Where the words are, measured rather than guessed, so a flower's dark
  // centre can be kept off them. The pale washes over type are fine; it is
  // the boss and its ring that take body copy to 1.67:1.
  function textBoxes() {
    var hb = hero.getBoundingClientRect(), out = [];
    ['h1', '.lede'].forEach(function (sel) {
      var el = document.querySelector('#heroAi .heroAi__text ' + sel);
      if (!el) return;
      var r = el.getBoundingClientRect();
      out.push({ l: r.left - hb.left, t: r.top - hb.top,
                 r: r.right - hb.left, b: r.bottom - hb.top, sel: sel });
    });
    return out;
  }

  function clears(x, y, pad, boxes, skip) {
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      if (b.sel === skip) continue;
      if (x > b.l - pad && x < b.r + pad && y > b.t - pad && y < b.b + pad) return false;
    }
    return true;
  }

  function build() {
    stems = [];
    var boxes = textBoxes();
    var drifts = makeDrifts();
    var band = H * 0.46;
    var total = Math.round(W / 10);
    var flowerCount = Math.round(total * 0.16);   // each bloom carries more, so fewer
    var grassCount = total - flowerCount;

    // Purely random x clumped the flowers: several would pile up in one place
    // and leave stretches bare. Each flower gets its own band of the width and
    // a jittered position inside it, which spreads them without lining them up.
    var span = (W + 60) / flowerCount;

    function make(isFlower, x) {
      var h = isFlower ? rnd(0.26, 0.88) * band : rnd(0.16, 1) * band;
      var lift = h / band;
      return {
        x: x,
        h: h,
        w: (isFlower ? rnd(1.6, 2.8) : rnd(0.9, 1.9)) * (1 - lift * 0.3),
        phase: Math.random() * Math.PI * 2,
        rate: rnd(0.25, 0.55),
        amp: rnd(6, 16) * lift,
        colour: (!isFlower && Math.random() < 0.13)
          ? DRIED[(Math.random() * DRIED.length) | 0]
          : STEM[(Math.random() * STEM.length) | 0],
        fade: 0.5 + (1 - lift) * 0.5,
        nudge: 0, nudgeV: 0,
        grow: 0,
        delay: rnd(0, 0.9) + (1 - lift) * 0.5,   // short ones come up first
        leaves: (function () {
          var out = [], c = isFlower ? ((rnd(1, 3)) | 0) : ((rnd(3, 7)) | 0);
          for (var li = 0; li < c; li++) {
            out.push({ at: rnd(0.18, 0.88), side: Math.random() < 0.5 ? -1 : 1,
                       len: rnd(9, 21), w: rnd(2.4, 5) });
          }
          return out;
        })(),
        dried: !isFlower && Math.random() < 0.13,
        pod: (!isFlower && Math.random() < 0.18) ? rnd(3.5, 7) : 0,
        bloom: isFlower ? makeBloom(x, lift, drifts) : null
      };
    }

    // A statement poppy: a long green stem with a lazy S in it, two or three
    // big leaves, and a head several times the size of anything else here.
    // A capsule is a ribbed green pod with a flat crowned disc on top; a bud
    // is an ovoid that nods off the stem, half of them already showing the
    // colour they are about to open into.
    function makeBud(pick, i) {
      var capsule = Math.random() < 0.55;
      var green = GREEN[(Math.random() * GREEN.length) | 0];
      var r = rnd(7, 13);
      return {
        x: pick.x, h: pick.h, w: rnd(2.2, 3.6),
        phase: Math.random() * Math.PI * 2,
        rate: rnd(0.22, 0.42), amp: rnd(9, 20),
        colour: green, fade: 0.92, nudge: 0, nudgeV: 0,
        grow: 0, delay: rnd(0.15, 0.8),
        leaves: (function () {
          var out = [], c = (rnd(1, 2.99)) | 0;
          for (var li = 0; li < c; li++) {
            out.push({ at: rnd(0.24, 0.66), side: li % 2 ? 1 : -1,
                       len: rnd(12, 24), w: rnd(3.5, 6.5) });
          }
          return out;
        })(),
        pod: 0, bloom: null,
        cap: capsule ? { r: r * 1.15, ribs: (rnd(6, 10)) | 0,
                         disc: '#cfe0bd', line: '#5f8a3f' } : null,
        bud: capsule ? null : {
          r: r, tilt: rnd(0.5, 1.25) * (Math.random() < 0.5 ? -1 : 1),
          colour: Math.random() < 0.5 ? green
                : POPPY[(Math.random() * POPPY.length) | 0].w[1],
          seam: '#ffffff'
        }
      };
    }

    function makeMid(pick, i) {
      var warm = Math.random() < 0.34;
      var pal = warm ? POPPY[(Math.random() * POPPY.length) | 0]
                     : WASH[(Math.random() * WASH.length) | 0];
      var R = pick.r;
      var kind = Math.random() < 0.55 ? 'rosette' : (Math.random() < 0.6 ? 'poppy' : 'cloud');
      var b = {
        kind: kind, r: R, pal: pal,
        lobes: kind === 'poppy' ? ((rnd(4, 5.99)) | 0)
             : kind === 'cloud' ? ((rnd(2, 3.99)) | 0) : ((rnd(5, 7.99)) | 0),
        wob: kind === 'cloud' ? rnd(0.13, 0.18) : rnd(0.07, 0.12),
        spin: rnd(-Math.PI, Math.PI), seed: rnd(0, 100),
        depth: 0.3, grain: Math.round(R * 2.4),
        strong: true, lobeDepth: 0.55, haloScale: 1.16, haloAlpha: 0.42,
        sprite: null
      };
      b.washes = makeWashes(b);
      b.pools = makePools(b);
      b.stamens = makeStamens(b);
      return {
        x: pick.x, h: pick.h, w: rnd(3, 4.6),
        phase: Math.random() * Math.PI * 2,
        rate: rnd(0.2, 0.38), amp: rnd(10, 20),
        colour: SAGE[(Math.random() * SAGE.length) | 0],
        fade: 0.9, nudge: 0, nudgeV: 0,
        grow: 0, delay: 0.3 + i * 0.16,
        leaves: (function () {
          var out = [], c = (rnd(2, 3.99)) | 0;
          for (var li = 0; li < c; li++) {
            out.push({ at: rnd(0.2, 0.78), side: li % 2 ? 1 : -1,
                       len: rnd(18, 34), w: rnd(5, 9) });
          }
          return out;
        })(),
        pod: 0, bloom: b
      };
    }

    function makeTall(pick, i, crossing) {
      var x = pick.x, head = pick.h, R = pick.r;
      var bendA = rnd(-58, 58);
      var pal = POPPY[(Math.random() * POPPY.length) | 0];
      var b = {
        kind: 'poppy', r: R, pal: pal,
        lobes: (rnd(4, 6.99)) | 0,
        wob: rnd(0.1, 0.15),                  // poppy petals crumple
        spin: rnd(-Math.PI, Math.PI), seed: rnd(0, 100),
        depth: 0, grain: Math.round(R * 3),
        // At this size the usual wash is a glow rather than a flower: the
        // colour has to be stronger, the lobes deeper and the halo smaller,
        // or a 120px bloom reads as a light leak.
        strong: true, lobeDepth: 0.62, haloScale: 1.1, haloAlpha: 0.34,
        ring: pal.ring, boss: true, sprite: null
      };
      b.washes = makeWashes(b);
      b.pools = makePools(b);
      b.stamens = makeStamens(b);
      return {
        // Only the one crossing the headline is painted in front of the
        // text. The rest go behind it, where the scrim under the type keeps
        // the body copy legible over them; in front, they washed over the
        // right-hand end of every line of it.
        x: x, h: head, w: rnd(5.5, 8.5), tallOne: true, front: !!crossing,
        bendA: bendA, bendB: -bendA * rnd(0.5, 1.2),
        phase: Math.random() * Math.PI * 2,
        rate: rnd(0.16, 0.3), amp: rnd(14, 26),
        colour: GREEN[(Math.random() * GREEN.length) | 0],
        fade: 1, nudge: 0, nudgeV: 0,
        grow: 0, delay: 0.5 + i * 0.3,        // they come up last, and are the reveal
        leaves: (function () {
          var out = [], c = (rnd(2, 3.99)) | 0;
          for (var li = 0; li < c; li++) {
            out.push({ at: rnd(0.22, 0.72), side: li % 2 ? 1 : -1,
                       len: rnd(34, 62), w: rnd(9, 17) });
          }
          return out;
        })(),
        pod: 0, bloom: b
      };
    }

    function makeBloom(x, lift, drifts) {
      var kind = pickKind();
      var pal = paletteFor(drifts, x);
      var R = rnd(34, 74) * (1 - lift * 0.3);
      var b = {
        kind: kind,
        r: R,
        pal: pal,
        lobes: kind === 'poppy' ? ((rnd(4, 5.99)) | 0)
             : kind === 'cloud' ? ((rnd(2, 3.99)) | 0)
             : ((rnd(5, 7.99)) | 0),
        wob: kind === 'cloud' ? rnd(0.13, 0.19)
           : kind === 'poppy' ? rnd(0.07, 0.11)
           : rnd(0.05, 0.09),
        spin: rnd(-Math.PI, Math.PI),
        seed: rnd(0, 100),
        // Depth is in the paint as well as in size and alpha: the washes at
        // the back are thinner and blurrier, the ones in front stronger.
        depth: lift,
        grain: Math.round(R * (2.4 - lift)),
        sprite: null
      };
      b.washes = makeWashes(b);
      b.pools = makePools(b);
      b.stamens = makeStamens(b);
      return b;
    }

    for (var f = 0; f < flowerCount; f++) {
      // inset from the band edges, so two neighbours cannot end up touching
      stems.push(make(true, -30 + span * (f + rnd(0.22, 0.78))));
    }
    for (var g = 0; g < grassCount; g++) {
      stems.push(make(false, rnd(-30, W + 30)));   // grass may clump, it reads as grass
    }

    // ---- the tall ones ----------------------------------------------------
    // Two to four poppies at three or four times the size of the rest, in the
    // outer quarters of the width where the body copy does not reach, tall
    // enough that the heads cross the headline. The scale contrast is what
    // the reference is really made of; the little ones become the meadow
    // behind them rather than the subject.
    var tallN = W < 560 ? 2 : (W < 1000 ? 3 : 4);
    // Exactly one is allowed up level with the headline, and only at the very
    // edge of the width, so what it crosses is the first or last letter.
    // Letting several up there left "AI-powered" unreadable.
    // ---- the middle tier --------------------------------------------------
    // The jump from a 40px bloom to a 110px one was too abrupt to read as
    // depth; it read as two unrelated drawings. These sit between, on sage
    // stems, and a third of them borrow the poppies' warm palette so the
    // temperature changes by degrees rather than all at once.
    var midN = W < 560 ? 2 : (W < 1000 ? 3 : (4 + ((Math.random() * 2) | 0)));
    for (var mq = 0; mq < midN; mq++) {
      var mpick = null;
      for (var ma = 0; ma < 24 && !mpick; ma++) {
        var mx2 = rnd(0.03, 0.97) * W;
        var mh = rnd(0.34, 0.5) * H;
        var mr = Math.min(W * 0.095, rnd(58, 88));
        if (clears(mx2, H - mh, mr * 0.5, boxes, 'h1')) mpick = { x: mx2, h: mh, r: mr };
      }
      if (mpick) stems.push(makeMid(mpick, mq));
    }

    // ---- buds and seed capsules -------------------------------------------
    // Bare green stems carrying either a nodding bud or a poppy's seed
    // capsule, which is the thing the reference has most of between its
    // flowers and the thing a meadow of open blooms is always missing.
    var budN = W < 560 ? 3 : (W < 1000 ? 5 : (7 + ((Math.random() * 3) | 0)));
    for (var bq = 0; bq < budN; bq++) {
      var bpick = null;
      for (var ba = 0; ba < 18 && !bpick; ba++) {
        var bx2 = rnd(0.02, 0.98) * W, bh = rnd(0.26, 0.56) * H;
        if (clears(bx2, H - bh, 26, boxes, 'h1')) bpick = { x: bx2, h: bh };
      }
      if (bpick) stems.push(makeBud(bpick, bq));
    }

    // One poppy is allowed through the headline on a wide screen, where it
    // crops a letter and the words still read. On a phone the text block is
    // most of the hero and the same flower lands across the body copy, so
    // there the whole meadow stays behind the words.
    var crosser = W < 760 ? -1 : (Math.random() * tallN) | 0;
    for (var q = 0; q < tallN; q++) {
      var left = (q % 2) === 0, isX = q === crosser;
      // Try a few placements and take the first whose centre clears the
      // words. The one crossing the headline is excused that box, since it
      // is painted in front and crops a letter deliberately, but not the
      // body copy.
      var pick = null;
      for (var a = 0; a < 30 && !pick; a++) {
        var tx = isX ? (left ? rnd(0.02, 0.1) : rnd(0.9, 0.98)) * W
                     : (left ? rnd(0.05, 0.36) : rnd(0.64, 0.95)) * W;
        var th = (isX ? rnd(0.64, 0.74) : rnd(0.48, 0.70)) * H;
        var tr = Math.min(W * 0.13, rnd(84, 122));
        if (clears(tx, H - th, tr * 0.62, boxes, isX ? 'h1' : null))
          pick = { x: tx, h: th, r: tr };
      }
      if (pick) stems.push(makeTall(pick, q, isX));
    }

    stems.sort(function (a, b) { return b.h - a.h; });   // tall behind, short in front

    flyers = [];
    var n = W < 560 ? 3 : (W < 1000 ? 5 : 7);
    // Dealt from a shuffled palette rather than drawn at random, or seven
    // butterflies routinely come out wearing four colours between them.
    var deck = WINGS.slice();
    for (var sh = deck.length - 1; sh > 0; sh--) {
      var sw = (Math.random() * (sh + 1)) | 0, tmp = deck[sh];
      deck[sh] = deck[sw]; deck[sw] = tmp;
    }
    for (var j = 0; j < n; j++) {
      flyers.push({
        x: rnd(0, W), y: rnd(H * 0.1, H * 0.85),
        vx: rnd(-0.5, 0.5) || 0.3, vy: rnd(-0.2, 0.2),
        size: rnd(17, 27),
        flap: Math.random() * Math.PI * 2,
        // A wide spread of speeds, not a narrow one: at 0.2 to 0.3 every
        // butterfly beat its wings within a third of the others and a dozen
        // of them read as one animation playing several times.
        flapRate: rnd(0.14, 0.44),
        restRate: rnd(0.05, 0.13),
        burstT: rnd(0.2, 1.8), gliding: Math.random() < 0.4,
        wing: deck[j % deck.length],
        // The flutter: a small, fast, flattened loop that the butterfly
        // rides while the path underneath it does the travelling, and whose
        // tilt turns slowly, so the two together trace a rosette rather than
        // a line. This is what a butterfly does that a bee does not.
        loopPhase: rnd(0, 6.283), loopRate: rnd(3.4, 6.0),
        loopA: rnd(12, 26), loopB: rnd(3.5, 8),
        loopTilt: rnd(0, 6.283), loopSpin: rnd(-0.62, 0.62),
        flutter: 1, ox: 0, oy: 0,
        drawX: 0, drawY: 0, lastX: 0, lastY: 0, hx: 1, hy: 0, heading: 0,
        state: 'drift', wait: rnd(2, 9), target: null, rest: 0, chase: 0,
        phase: Math.random() * 6.283, lead: null, chasedBy: null, chaseT: 0,
        preferPerch: false
      });
      var nf = flyers[flyers.length - 1];
      nf.drawX = nf.lastX = nf.x; nf.drawY = nf.lastY = nf.y;
    }
    // One of them makes for the headline straight away, so the landing is the
    // first thing you see rather than something you have to wait around for.
    if (flyers.length) { flyers[0].preferPerch = true; flyers[0].wait = 1.4; }
  }

  // Where a butterfly can stand on the headline. Three points per line put
  // them in the gaps between letters as often as on them, so instead each
  // perch is the crown of one round letter: the letter's own centre, at its
  // own height. A butterfly then straddles a curve rather than hovering over
  // a space.
  //
  // Round-topped letters, split by where their top actually is. The straight
  // and pointed ones (i l t f v w x z k) are left out: there is nothing to
  // sit on.
  var ROUND_X = 'acegmnopqrsu';      // tops out at the x-height
  var ROUND_TALL = 'bdh';            // tops out at the ascender
  var ROUND_CAP = 'OCGSQ';           // round capitals

  function measurePerches() {
    perches = [];
    var h1 = document.querySelector('#heroAi .heroAi__text h1');
    if (!h1 || !document.createRange) return;
    var hr = hero.getBoundingClientRect();
    var cs = getComputedStyle(h1);

    // The font's own metrics, measured rather than assumed: the x-height, the
    // ascender and the cap height all differ per typeface and per weight.
    var probe = document.createElement('canvas').getContext('2d');
    probe.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    var mx1 = probe.measureText('x'), md = probe.measureText('d'), mo = probe.measureText('O');
    var xHeight = mx1.actualBoundingBoxAscent;
    var ascender = md.actualBoundingBoxAscent;
    var capHeight = mo.actualBoundingBoxAscent;
    var fAsc = mx1.fontBoundingBoxAscent, fDesc = mx1.fontBoundingBoxDescent;
    if (!xHeight || !fAsc) return;                 // no metrics, no perches

    var walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT, null, false);
    var rng = document.createRange(), node, found = [];
    while ((node = walker.nextNode())) {
      var txt = node.nodeValue;
      for (var i = 0; i < txt.length; i++) {
        var ch = txt.charAt(i);
        var rise = ROUND_X.indexOf(ch) >= 0 ? xHeight
                 : ROUND_TALL.indexOf(ch) >= 0 ? ascender
                 : ROUND_CAP.indexOf(ch) >= 0 ? capHeight : 0;
        if (!rise) continue;
        rng.setStart(node, i); rng.setEnd(node, i + 1);
        var r = rng.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        // The rect a range gives is the line box, not the glyph, so the
        // baseline has to be placed inside it before the crown can be.
        var baseline = r.top + (r.height - (fAsc + fDesc)) / 2 + fAsc;
        found.push({ x: r.left + r.width / 2 - hr.left, y: baseline - rise - hr.top });
      }
    }

    // Thin them out, or a row of neighbouring letters gives a row of perches
    // a few pixels apart and they all read as the same spot.
    var gap = parseFloat(cs.fontSize) * 0.55;
    found.sort(function (a, b) { return a.y - b.y || a.x - b.x; });
    for (var j = 0; j < found.length; j++) {
      var ok = true;
      for (var k = 0; k < perches.length; k++) {
        if (Math.abs(perches[k].x - found[j].x) < gap &&
            Math.abs(perches[k].y - found[j].y) < gap) { ok = false; break; }
      }
      if (ok) perches.push(found[j]);
    }
  }

  // Where a stem's tip is, with the wind and with any push from the pointer.
  function tipOf(s, t) {
    var sway = Math.sin(t * s.rate + s.phase) * s.amp * (0.6 + wind * 0.8) * s.grow + s.nudge;
    return { x: s.x + sway, y: H - s.h * s.grow, sway: sway };
  }

  // Where a point sits on a stem's own curve: a quadratic for the little
  // ones, a cubic with two opposed controls for the tall ones, which is what
  // puts the lazy S in them.
  function stemPoint(s, u, tip, grown) {
    var mt = 1 - u;
    if (s.tallOne) {
      var c1x = s.x + s.bendA * s.grow, c1y = H - grown * 0.34;
      var c2x = s.x + s.bendB * s.grow + tip.sway * 0.5, c2y = H - grown * 0.72;
      return {
        x: mt*mt*mt*s.x + 3*mt*mt*u*c1x + 3*mt*u*u*c2x + u*u*u*tip.x,
        y: mt*mt*mt*(H+2) + 3*mt*mt*u*c1y + 3*mt*u*u*c2y + u*u*u*tip.y,
        c1x: c1x, c1y: c1y, c2x: c2x, c2y: c2y
      };
    }
    var cx = s.x + tip.sway * 0.35, cy = H - grown * 0.55;
    return { x: mt*mt*s.x + 2*mt*u*cx + u*u*tip.x,
             y: mt*mt*(H+2) + 2*mt*u*cy + u*u*tip.y, cx: cx, cy: cy };
  }

  function drawStem(c, s, t) {
    var tip = tipOf(s, t);
    var grown = s.h * s.grow;
    if (grown < 2) return;
    c.globalAlpha = s.fade;
    c.fillStyle = s.colour;

    // A blade, not a hairline: filled and tapering to a point, so it does not
    // end in a stub the way a stroked line does.
    var w = s.w * 1.9;
    var g0 = stemPoint(s, 0.5, tip, grown);
    c.beginPath();
    c.moveTo(s.x - w / 2, H + 2);
    if (s.tallOne) {
      c.bezierCurveTo(g0.c1x - w * 0.3, g0.c1y, g0.c2x - w * 0.3, g0.c2y, tip.x, tip.y);
      c.bezierCurveTo(g0.c2x + w * 0.3, g0.c2y, g0.c1x + w * 0.3, g0.c1y, s.x + w / 2, H + 2);
    } else {
      c.quadraticCurveTo(g0.cx - w * 0.22, g0.cy, tip.x, tip.y);
      c.quadraticCurveTo(g0.cx + w * 0.22, g0.cy, s.x + w / 2, H + 2);
    }
    c.closePath();
    c.fill();

    // Leaves up the blade, alternating sides, smaller toward the tip. This is
    // most of what makes it read as grass rather than as a line.
    for (var i = 0; i < s.leaves.length; i++) {
      var lf = s.leaves[i];
      if (s.grow < lf.at) continue;                 // a leaf appears as it is reached
      var u = lf.at;                                // 0 at the base, 1 at the tip
      var pt = stemPoint(s, u, tip, grown);
      var len = lf.len * (1 - u * 0.45) * s.grow;
      c.save();
      c.translate(pt.x, pt.y);
      c.rotate(lf.side * (0.75 + u * 0.5) + tip.sway * 0.004);
      c.beginPath();
      // a pointed leaf: out along the spine and back
      c.moveTo(0, 0);
      c.quadraticCurveTo(len * 0.5, -lf.w, len, 0);
      c.quadraticCurveTo(len * 0.5,  lf.w, 0, 0);
      c.fill();
      c.restore();
    }

    // A dried blade carries a spike of seed along its top third, which is
    // most of the texture between the flowers in a late-summer meadow.
    if (s.dried && s.grow > 0.5) {
      var n = 9;
      for (var k = 0; k < n; k++) {
        var uu = 0.62 + 0.36 * (k / (n - 1));
        if (s.grow < uu) continue;
        var sp = stemPoint(s, uu, tip, grown);
        var side = k % 2 ? 1 : -1;
        c.beginPath();
        c.ellipse(sp.x + side * s.w * 1.5, sp.y, s.w * 1.5, s.w * 0.95,
                  side * 0.5, 0, Math.PI * 2);
        c.fill();
      }
    }

    // A poppy's seed capsule: the pod, its ribs, and the crowned disc that
    // sits flat on top of it.
    if (s.cap && s.grow > 0.55) {
      var cp = s.cap, cy2 = tip.y + cp.r * 0.78;
      c.save();
      c.translate(tip.x, cy2);
      c.rotate(tip.sway * 0.004);
      c.beginPath();
      c.ellipse(0, 0, cp.r * 0.78, cp.r, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = cp.line;
      c.globalAlpha = s.fade * 0.32;
      c.lineWidth = Math.max(0.7, cp.r * 0.09);
      for (var rb = 0; rb < cp.ribs; rb++) {
        var rx = (-1 + 2 * (rb + 0.5) / cp.ribs) * cp.r * 0.62;
        c.beginPath();
        c.moveTo(rx, -cp.r * 0.72);
        c.quadraticCurveTo(rx * 1.22, 0, rx, cp.r * 0.72);
        c.stroke();
      }
      c.globalAlpha = s.fade;
      c.fillStyle = cp.disc;
      c.beginPath();
      c.ellipse(0, -cp.r * 0.92, cp.r * 0.72, cp.r * 0.26, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = cp.line;
      c.globalAlpha = s.fade * 0.55;
      c.lineWidth = Math.max(0.7, cp.r * 0.1);
      for (var sp2 = 0; sp2 < cp.ribs; sp2++) {
        var sx = (-1 + 2 * (sp2 + 0.5) / cp.ribs) * cp.r * 0.6;
        c.beginPath();
        c.moveTo(0, -cp.r * 0.92);
        c.lineTo(sx, -cp.r * 0.92 + (Math.abs(sx) < cp.r * 0.2 ? -cp.r * 0.2 : cp.r * 0.16));
        c.stroke();
      }
      c.globalAlpha = s.fade;
      c.fillStyle = s.colour;
      c.restore();
    }

    // A bud, nodding off the end of its stem.
    if (s.bud && s.grow > 0.55) {
      var bd = s.bud;
      c.save();
      c.translate(tip.x, tip.y + bd.r * 0.5);
      c.rotate(bd.tilt + tip.sway * 0.006);
      c.fillStyle = bd.colour;
      c.beginPath();
      c.ellipse(0, 0, bd.r * 0.6, bd.r, 0, 0, Math.PI * 2);
      c.fill();
      // the seam where the two sepals meet, which is what makes it a bud
      c.globalAlpha = s.fade * 0.4;
      c.fillStyle = bd.seam;
      c.beginPath();
      c.ellipse(-bd.r * 0.17, 0, bd.r * 0.12, bd.r * 0.82, 0, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = s.fade;
      c.fillStyle = s.colour;
      c.restore();
    }

    // A few carry a seed head, which stops every blade ending the same way.
    if (s.pod && s.grow > 0.85) {
      c.beginPath();
      c.ellipse(tip.x, tip.y + s.pod, s.pod * 0.5, s.pod, tip.sway * 0.01, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
  }

  // ---------- watercolour blooms -------------------------------------------
  // Painted once into its own canvas and then stamped every frame, exactly as
  // the halftone blooms were, so the cost per frame has not moved.
  //
  // What gets painted is paint, not a shape with a texture over it. Each wash
  // is an outline that wobbles rather than a clean curve, filled with a
  // gradient that is palest in the middle and strongest just inside the edge,
  // because that is where pigment collects as water dries back. Two or three
  // of those are multiplied over one another, slightly offset, so the overlaps
  // deepen and shift hue the way wet colour does. A cooler halo goes in behind
  // and shows only past the edge. Then the heart is lifted back out, so the
  // paper shows through rather than a dark blob sitting there.

  var KINDS = [['rosette', 0.34], ['poppy', 0.26], ['cloud', 0.22], ['cluster', 0.18]];
  function pickKind() {
    var r = Math.random(), acc = 0;
    for (var i = 0; i < KINDS.length; i++) { acc += KINDS[i][1]; if (r < acc) return KINDS[i][0]; }
    return 'rosette';
  }

  function hexA(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' +
           a.toFixed(3) + ')';
  }

  // Where each wash sits, how big it is and which colour it carries. A
  // cluster is the same machinery with the washes scattered over a dome
  // instead of stacked on one another, which is cow parsley rather than a
  // flower.
  function makeWashes(b) {
    var out = [], P = b.pal, i;
    if (b.kind === 'cluster') {
      var n = (rnd(6, 10)) | 0;
      for (i = 0; i < n; i++) {
        var t = -1 + 2 * (i + rnd(0.2, 0.8)) / n;
        out.push({ dx: t * 0.62, dy: -0.42 + 0.34 * t * t + rnd(-0.08, 0.08),
                   scale: rnd(0.26, 0.4), colour: P.w[(Math.random() * P.w.length) | 0],
                   alpha: rnd(0.5, 0.68), spin: rnd(-1, 1), seed: rnd(0, 100),
                   blur: 0.035 });
        }
      return out;
    }
    var layers = b.kind === 'cloud' ? 4 : 3;
    for (i = 0; i < layers; i++) {
      out.push({
        // pushed about, so the bloom is lopsided the way paint is rather
        // than three rings sharing one centre
        dx: rnd(-0.17, 0.17), dy: rnd(-0.17, 0.17),
        scale: 1 - i * rnd(0.08, 0.2),
        colour: P.w[Math.min(P.w.length - 1, i)],
        alpha: (b.strong ? [0.78, 0.66, 0.56, 0.48] : [0.62, 0.54, 0.46, 0.4])[i],
        spin: rnd(-0.5, 0.5), seed: rnd(0, 100),
        // the layer at the back is the blurriest, which is what gives the
        // bloom an edge that is wet rather than cut
        blur: 0.06 - i * 0.012
      });
    }
    return out;
  }

  function makePools(b) {
    var out = [], n = b.kind === 'cluster' ? 0 : ((rnd(1, 3.99)) | 0), deep = b.pal.w[b.pal.w.length - 1];
    for (var i = 0; i < n; i++) {
      var a = rnd(0, Math.PI * 2), d = rnd(0.18, 0.44);
      out.push({ dx: Math.cos(a) * d, dy: Math.sin(a) * d,
                 scale: rnd(0.3, 0.52), colour: Math.random() < 0.5 ? deep : b.pal.w[1],
                 alpha: rnd(0.26, 0.42), spin: rnd(-1, 1), seed: rnd(0, 100) });
    }
    return out;
  }

  // The ring of stamens at the centre, the one hard detail in a soft flower.
  function makeStamens(b) {
    if (b.kind === 'cluster') return [];
    var out = [], n = b.boss ? ((rnd(22, 34)) | 0) : ((rnd(8, 14)) | 0);
    var spread = b.boss ? rnd(0.13, 0.19) : rnd(0.1, 0.15);
    for (var i = 0; i < n; i++) {
      var a = i / n * Math.PI * 2 + rnd(-0.12, 0.12);
      out.push({ x: Math.cos(a) * spread * rnd(0.8, 1.25),
                 y: Math.sin(a) * spread * rnd(0.8, 1.25),
                 r: rnd(0.018, 0.032), dark: Math.random() < 0.35 });
    }
    return out;
  }

  // A closed, ragged outline: the lobes, a slow wander and a fine tremor.
  // Without the tremor it reads as vector art rather than as a wet edge.
  function deckle(g, cx, cy, R, lobes, spin, wob, seed, depth) {
    var N = 168;
    var floor = depth ? 1 - depth : 0.52;
    g.beginPath();
    for (var i = 0; i <= N; i++) {
      var th = i / N * Math.PI * 2;
      var k = Math.abs(Math.cos(lobes * (th - spin) / 2));
      var base = floor + (1 - floor) * Math.pow(k, depth ? 0.72 : 0.55);
      var n = 0.55 * Math.sin(th * 3 + seed)
            + 0.28 * Math.sin(th * 7.3 + seed * 2.1)
            + 0.17 * Math.sin(th * 17.7 + seed * 3.7);
      var rr = R * base * (1 + wob * n);
      var x = cx + Math.cos(th) * rr, y = cy + Math.sin(th) * rr;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath();
  }

  function washBlob(g, cx, cy, R, colour, alpha, lobes, spin, wob, seed, depth) {
    var grd = g.createRadialGradient(cx, cy, R * 0.04, cx, cy, R);
    grd.addColorStop(0,    hexA(colour, alpha * 0.58));
    grd.addColorStop(0.42, hexA(colour, alpha * 0.9));
    grd.addColorStop(0.84, hexA(colour, alpha));        // the rim the water leaves
    grd.addColorStop(1,    hexA(colour, alpha * 0.38));
    g.fillStyle = grd;
    deckle(g, cx, cy, R, lobes, spin, wob, seed, depth);
    g.fill();
  }

  function paintBloom(b) {
    // The canvas has to hold the halo, and the halo reaches past the bloom by
    // its own scale, again by the wobble on its outline, and again by its
    // blur. At a flat 0.36R it did not: the halo ran off the edge and was cut
    // square against it, which is a straight line across the top of a flower.
    var R = b.r;
    var halo = b.haloScale || (b.kind === 'cluster' ? 0.98 : 1.26);
    var pad = R * Math.max(0.3, halo * (1 + b.wob) - 1 + 0.2);
    var size = Math.ceil((R + pad) * 2), m = size / 2;
    var cv = document.createElement('canvas');
    cv.width = cv.height = Math.ceil(size * DPR);
    var g = cv.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);

    // A blur is the difference between paint and a shape, and it is paid once
    // per flower rather than per frame. Where the browser has no canvas
    // filter the gradients alone still carry it, just more crisply.
    var canBlur = false;
    try { g.filter = 'blur(1px)'; canBlur = (g.filter === 'blur(1px)'); g.filter = 'none'; }
    catch (e) { canBlur = false; }
    function blur(px) { if (canBlur) g.filter = px ? 'blur(' + px.toFixed(2) + 'px)' : 'none'; }

    var P = b.pal, i;

    for (i = 0; i < b.washes.length; i++) {
      var w = b.washes[i];
      blur(R * w.blur);
      // the first lays the colour down, the rest stain what is already there
      g.globalCompositeOperation = i === 0 ? 'source-over' : 'multiply';
      washBlob(g, m + w.dx * R, m + w.dy * R, R * w.scale, w.colour, w.alpha,
               b.lobes, b.spin + w.spin, b.wob, w.seed, b.lobeDepth);
    }
    // Pools: where the pigment ran together and dried darker. Two or three
    // of these are most of what separates paint from an airbrush.
    if (b.pools) {
      g.globalCompositeOperation = 'multiply';
      for (i = 0; i < b.pools.length; i++) {
        var pl = b.pools[i];
        blur(R * 0.05);
        washBlob(g, m + pl.dx * R, m + pl.dy * R, R * pl.scale, pl.colour, pl.alpha,
                 3, pl.spin, 0.22, pl.seed);
      }
    }
    blur(0);

    // Granulation: the grain pigment leaves behind in the paper.
    g.globalCompositeOperation = 'multiply';
    for (i = 0; i < b.grain; i++) {
      var a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * R * 0.92;
      g.fillStyle = hexA(P.w[(Math.random() * P.w.length) | 0], rnd(0.04, 0.11));
      g.beginPath();
      g.arc(m + Math.cos(a) * rr, m + Math.sin(a) * rr, rnd(0.5, 1.7), 0, Math.PI * 2);
      g.fill();
    }

    // The halo, strictly behind: destination-over means it can only appear
    // where no paint has landed, so it rims the bloom instead of muddying it.
    g.globalCompositeOperation = 'destination-over';
    blur(R * 0.1);
    washBlob(g, m, m, R * (b.haloScale || (b.kind === 'cluster' ? 0.98 : 1.26)), P.halo,
             b.haloAlpha || 0.52, b.lobes, b.spin + 0.6, b.wob * 1.6, b.seed + 11, b.lobeDepth);
    blur(0);

    // The heart, lifted back out so the paper shows through it.
    if (b.kind !== 'cluster') {
      g.globalCompositeOperation = 'destination-out';
      var hole = g.createRadialGradient(m, m, 0, m, m, R * 0.18);
      hole.addColorStop(0, 'rgba(0,0,0,1)');
      hole.addColorStop(0.55, 'rgba(0,0,0,0.9)');
      hole.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = hole;
      g.fillRect(0, 0, size, size);
    }

    // A poppy has a dark ring round its boss, and that ring is most of what
    // says poppy rather than flower.
    if (b.ring) {
      g.globalCompositeOperation = 'multiply';
      blur(R * 0.03);
      g.strokeStyle = hexA(b.ring, 0.42);
      g.lineWidth = R * 0.11;
      g.beginPath();
      g.arc(m, m, R * 0.215, 0, Math.PI * 2);
      g.stroke();
      blur(0);
    }

    g.globalCompositeOperation = 'source-over';
    for (i = 0; i < b.stamens.length; i++) {
      var st = b.stamens[i];
      g.fillStyle = hexA(st.dark ? '#2f5f63' : P.stamen, rnd(0.55, 0.85));
      g.beginPath();
      g.arc(m + st.x * R, m + st.y * R, st.r * R, 0, Math.PI * 2);
      g.fill();
    }

    b.sprite = cv;
    b.spriteSize = size;
  }

  function drawBloom(c, s, t) {
    var b = s.bloom;
    if (!b.sprite) paintBloom(b);
    var tip = tipOf(s, t);
    // Overshoot a little on the way open, so it springs rather than inflates.
    var g = s.grow < 1 ? 1.08 * Math.sin(s.grow * Math.PI * 0.5) - 0.08 * s.grow : 1;
    if (g <= 0.01) return;
    c.save();
    c.translate(tip.x, tip.y);
    c.rotate(tip.sway * 0.012 + s.nudge * 0.013);   // the bloom tips with the stem
    c.scale(g, g);
    c.globalAlpha = s.fade;
    c.drawImage(b.sprite, -b.spriteSize / 2, -b.spriteSize / 2, b.spriteSize, b.spriteSize);
    c.globalAlpha = 1;
    c.restore();
  }

  function drawFlyer(f) {
    // Resting used to fold the wings almost shut, which left a sliver sitting
    // on the letter rather than a butterfly. They sit open now, and breathe
    // slowly rather than holding still.
    var open = f.state === 'rest'
      ? 0.84 + 0.14 * Math.sin(f.flap * 0.5)
      : 0.35 + 0.65 * Math.abs(Math.cos(f.flap));
    var s = f.size, ang = f.heading * 0.25;
    bx.save();
    bx.translate(f.drawX, f.drawY);
    bx.rotate(ang);
    for (var side = -1; side <= 1; side += 2) {
      bx.save();
      bx.scale(side * open, 1);
      bx.beginPath();
      bx.ellipse(s * 0.52, -s * 0.30, s * 0.56, s * 0.44, -0.28, 0, Math.PI * 2);
      bx.fillStyle = f.wing.fore; bx.globalAlpha = 0.92; bx.fill();
      bx.beginPath();
      bx.ellipse(s * 0.40, s * 0.34, s * 0.38, s * 0.30, 0.3, 0, Math.PI * 2);
      bx.fillStyle = f.wing.hind; bx.globalAlpha = 0.85; bx.fill();
      bx.restore();
    }
    bx.globalAlpha = 1;
    bx.beginPath(); bx.ellipse(0, 0, s * 0.085, s * 0.42, 0, 0, Math.PI * 2);
    bx.fillStyle = '#000645'; bx.fill();
    bx.strokeStyle = '#000645'; bx.lineWidth = Math.max(0.8, s * 0.045);
    bx.beginPath();
    bx.moveTo(-s * 0.04, -s * 0.38); bx.quadraticCurveTo(-s * 0.3, -s * 0.66, -s * 0.34, -s * 0.52);
    bx.moveTo( s * 0.04, -s * 0.38); bx.quadraticCurveTo( s * 0.3, -s * 0.66,  s * 0.34, -s * 0.52);
    bx.stroke();
    bx.restore();
  }

  // A butterfly settles either on a flower or on the headline itself.
  function pickTarget(preferPerch) {
    if (perches.length && (preferPerch || Math.random() < 0.42)) {
      var p = perches[(Math.random() * perches.length) | 0];
      return { kind: 'perch', px: p.x, py: p.y };
    }
    var f = stems.filter(function (s) { return s.bloom; });
    if (!f.length) return null;
    return { kind: 'flower', stem: f[(Math.random() * f.length) | 0] };
  }

  function goalOf(tg, t) {
    if (!tg) return null;
    if (tg.kind === 'perch') return { x: tg.px, y: tg.py };
    return tipOf(tg.stem, t);
  }

  // Someone to follow: near enough to be worth chasing, not already being
  // chased, not resting, and not the one chasing you.
  function findMate(f) {
    if (Math.random() > 0.34) return null;
    var pool = [];
    for (var i = 0; i < flyers.length; i++) {
      var o = flyers[i];
      if (o === f || o.chasedBy || o.lead === f || o.state === 'rest') continue;
      if (Math.hypot(o.x - f.x, o.y - f.y) < W * 0.5) pool.push(o);
    }
    return pool.length ? pool[(Math.random() * pool.length) | 0] : null;
  }

  function stepFlyer(f, dt, t) {
    // Wingbeats come in bursts with a glide in between, each butterfly on its
    // own clock, and the beat is measured in seconds rather than in frames.
    f.burstT -= dt;
    if (f.burstT <= 0) {
      f.gliding = !f.gliding;
      f.burstT = f.gliding ? rnd(0.25, 1.1) : rnd(0.6, 2.4);
    }
    var beat = f.state === 'rest' ? f.restRate
             : f.flapRate * (f.gliding ? 0.12 : 1);
    f.flap += beat * dt * 60;

    // The loop runs whatever the butterfly is doing; what changes is how much
    // of it shows. It fades out as one closes on a landing, or it would circle
    // the flower forever instead of settling on it, and it is off while
    // resting.
    f.loopPhase += f.loopRate * dt;
    f.loopTilt += f.loopSpin * dt;
    var ex = Math.cos(f.loopPhase) * f.loopA, ey = Math.sin(f.loopPhase) * f.loopB;
    var ct = Math.cos(f.loopTilt), st = Math.sin(f.loopTilt);
    f.ox = ex * ct - ey * st;
    f.oy = ex * st + ey * ct;
    if (f.state === 'drift') {
      f.wait -= dt;
      f.vx += (Math.random() - 0.5) * 0.045;
      // Kept inside the hero, but the whole of it, not just the meadow.
      f.vy += (Math.random() - 0.5) * 0.035 - (f.y > H * 0.9 ? 0.05 : 0) + (f.y < H * 0.08 ? 0.05 : 0);
      f.vx = Math.max(-1.05, Math.min(1.05, f.vx));
      f.vy = Math.max(-0.6, Math.min(0.6, f.vy));
      f.x += f.vx; f.y += f.vy;
      if (f.x < -50) f.x = W + 50; else if (f.x > W + 50) f.x = -50;
      if (f.wait <= 0) {
        var mate = f.preferPerch ? null : findMate(f);
        if (mate) {
          f.state = 'chase'; f.lead = mate; mate.chasedBy = f;
          f.chaseT = rnd(3.5, 7.5);
        } else {
          var s = pickTarget(f.preferPerch);
          f.preferPerch = false;
          if (s) { f.target = s; f.state = 'approach'; f.chase = 0; } else f.wait = 4;
        }
      }
    } else if (f.state === 'chase') {
      // Aim a little behind the leader and weave, so it reads as a chase
      // rather than a tow bar.
      var L = f.lead;
      f.chaseT -= dt;
      var bxg = L.x - L.vx * 22 + Math.cos(t * 2.1 + f.phase) * 26;
      var byg = L.y - L.vy * 22 + Math.sin(t * 2.7 + f.phase) * 18;
      var cdx = bxg - f.x, cdy = byg - f.y, cd = Math.hypot(cdx, cdy) || 1;
      var csp = Math.min(2.9, 0.09 * cd + 0.55);
      f.vx = (cdx / cd) * csp; f.vy = (cdy / cd) * csp;
      f.x += f.vx; f.y += f.vy;
      if (f.chaseT <= 0 || L.state === 'rest') {
        if (L.chasedBy === f) L.chasedBy = null;
        f.lead = null; f.state = 'drift'; f.wait = rnd(1.5, 5);
      }
    } else if (f.state === 'approach') {
      var goal = goalOf(f.target, t);
      if (!goal) { f.state = 'drift'; f.wait = 3; f.target = null; return; }
      var gx = goal.x, gy = goal.y - f.size * 0.42;
      var dx = gx - f.x, dy = gy - f.y, d = Math.hypot(dx, dy) || 1;
      f.chase += dt;
      if (d < 5) { f.state = 'rest'; f.rest = rnd(2.5, 6); f.chase = 0; }
      else if (f.chase > 9) { f.state = 'drift'; f.wait = rnd(3, 8); f.target = null; }
      else {
        // Speed falls away with the distance left, or it orbits and never lands.
        var sp = Math.min(3.2, 0.18 * d + 0.4);
        f.vx = (dx / d) * sp; f.vy = (dy / d) * sp;
        f.x += f.vx; f.y += f.vy;
      }
    } else if (f.state === 'rest') {
      var tp = goalOf(f.target, t);
      if (!tp) { f.state = 'drift'; f.wait = 3; f.target = null; return; }
      f.x = tp.x; f.y = tp.y - f.size * 0.42;
      f.vx = 0; f.vy = 0;
      f.rest -= dt;
      if (f.rest <= 0) {
        if (f.chasedBy) { f.chasedBy.lead = null; f.chasedBy.state = 'drift';
                          f.chasedBy.wait = rnd(1, 4); f.chasedBy = null; }
        f.state = 'drift'; f.wait = rnd(4, 11);
        f.vx = rnd(-0.6, 0.6) || 0.4; f.vy = -rnd(0.25, 0.6);
        f.target = null;
      }
    }

    // How much of the loop is showing: none while resting, easing away over
    // the last stretch of an approach, all of it otherwise.
    var want = 1;
    if (f.state === 'rest') want = 0;
    else if (f.state === 'approach' && f.target) {
      var gg = goalOf(f.target, t);
      if (gg) {
        var dd = Math.hypot(gg.x - f.x, gg.y - f.y - f.size * 0.42);
        want = Math.max(0, Math.min(1, dd / 130));
      }
    }
    f.flutter += (want - f.flutter) * Math.min(1, dt * 4.5);

    f.drawX = f.x + f.ox * f.flutter;
    f.drawY = f.y + f.oy * f.flutter;

    // The heading comes from where it is actually going, loop included, which
    // is what makes it bank into the turns instead of pointing straight on.
    var ddx = f.drawX - f.lastX, ddy = f.drawY - f.lastY;
    var k = Math.min(1, dt * 9);
    if (f.state === 'rest') { f.hx += (1 - f.hx) * k; f.hy += (0 - f.hy) * k; }
    else if (ddx || ddy) { f.hx += (ddx - f.hx) * k; f.hy += (ddy - f.hy) * k; }
    f.lastX = f.drawX; f.lastY = f.drawY;
    f.heading = Math.atan2(f.hy, f.hx);
  }

  // The pointer parts the meadow. Flowers and grass both lean away from it,
  // harder the faster it is moving, and the spring is left loose enough that
  // they sway back through the upright rather than stopping dead on it.
  function applyHover(dt) {
    mouse.speed *= Math.pow(0.05, dt);                  // the swipe dies away
    var drag = 0.9 + Math.min(1.8, mouse.speed / 1100); // 0.9 still, 2.7 flying
    for (var i = 0; i < stems.length; i++) {
      var s = stems[i];
      var push = 0;
      if (mouse.on) {
        var dx = (s.x + s.nudge) - mouse.x;
        var dy = (H - s.h) - mouse.y;
        var reach = s.bloom ? s.bloom.r * 4.2 + 150 : 110;
        var d = Math.hypot(dx, dy);
        if (d < reach) {
          var strength = (s.bloom ? 64 : 40) * drag;
          push = (dx / (d || 1)) * (1 - d / reach) * strength;
          push = Math.max(-130, Math.min(130, push));
        }
      }
      s.nudgeV += (push - s.nudge) * 16 * dt;
      s.nudgeV *= Math.pow(0.035, dt);                  // looser than before, so it sways
      s.nudge += s.nudgeV * dt;
    }
  }

  // ---------- loop ---------------------------------------------------------

  var last = 0, t = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000) || 0.016;
    last = now;
    if (running) {
      t += dt;
      wind = 0.5 + 0.5 * Math.sin(t * 0.21) * Math.sin(t * 0.07 + 1.3);
      // Each stem waits its turn, then comes up over about a second.
      for (var gi = 0; gi < stems.length; gi++) {
        var sg = stems[gi];
        if (sg.grow >= 1) continue;
        if (sg.delay > 0) sg.delay -= dt;
        else sg.grow = Math.min(1, sg.grow + dt / 1.1);
      }
    }
    applyHover(dt);

    mx.setTransform(DPR, 0, 0, DPR, 0, 0);
    mx.clearRect(0, 0, W, H);

    drawRipples(now);
    // Every stem first, then every bloom, so no line can cross a flower.
    var i;
    for (i = 0; i < stems.length; i++) if (!stems[i].front) drawStem(mx, stems[i], t);
    for (i = 0; i < stems.length; i++) if (!stems[i].front && stems[i].bloom) drawBloom(mx, stems[i], t);

    bx.setTransform(DPR, 0, 0, DPR, 0, 0);
    bx.clearRect(0, 0, W, H);
    // One tall poppy goes on the canvas above the text, so its head passes in
    // front of the headline the way the reference's does. It sits at the very
    // edge of the width, so what it crosses is the first or last letter.
    for (i = 0; i < stems.length; i++) if (stems[i].front) drawStem(bx, stems[i], t);
    for (i = 0; i < stems.length; i++) if (stems[i].front && stems[i].bloom) drawBloom(bx, stems[i], t);
    for (i = 0; i < flyers.length; i++) {
      if (running) stepFlyer(flyers[i], dt, t);
      drawFlyer(flyers[i]);
    }
  }

  // ---------- input, size, pause -------------------------------------------

  var lastMove = 0;
  hero.addEventListener('pointermove', function (e) {
    // A finger travelling across the hero is a scroll, not a hand held over
    // the meadow. The sweep it sent through the stems was the other half of
    // the jumpiness; the lean belongs to a mouse.
    if (e.pointerType === 'touch') return;
    var r = hero.getBoundingClientRect();
    var nx = e.clientX - r.left, ny = e.clientY - r.top;
    var now = performance.now(), gap = Math.max(8, now - lastMove);
    lastMove = now;
    if (mouse.on) {
      // how fast the pointer is travelling, in px per second, which is what
      // decides whether the meadow leans or is swept
      var sp = Math.hypot(nx - mouse.x, ny - mouse.y) / gap * 1000;
      mouse.speed = Math.max(mouse.speed * 0.5, Math.min(2600, sp));
    }
    mouse.x = nx; mouse.y = ny; mouse.on = true;
  });
  hero.addEventListener('pointerleave', function () { mouse.on = false; });

  // A mouse ripples the moment it goes down. A finger has to prove it meant
  // it: a scroll starts with a pointerdown too, so a touch ripple waits for a
  // lift that came quickly and hardly moved.
  function ripple(x, y) {
    var r = hero.getBoundingClientRect();
    ripples.push({ c: (x - r.left) / CELL, r: (y - r.top) / CELL,
                   t0: performance.now() });
    if (ripples.length > 6) ripples.shift();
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

  // A phone fires resize every time its address bar slides away, and the
  // hero is sized in svh, which that bar does not touch: the box is the same
  // size before and after. Rebuilding on it threw all 45 stems away and grew
  // a new meadow mid-scroll, which is what read as the hero restarting.
  var lastW = -1, lastH = -1, lastDPR = -1;
  function resize(force) {
    var w = hero.clientWidth, h = hero.clientHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (force !== true && w === lastW && h === lastH && dpr === lastDPR) return;
    lastW = w; lastH = h; lastDPR = dpr;
    W = w; H = h; DPR = dpr;
    [document.getElementById('heroAiAscii'), mc, bc].forEach(function (cv) {
      cv.width = Math.floor(W * DPR); cv.height = Math.floor(H * DPR);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
    });
    paintField();
    build();
    measurePerches();
  }

  // There is no pause control on this hero. The meadow is a slow sway and a
  // few butterflies, and the button sat over the flowers saying it could stop
  // something that barely looked like it was moving. The system setting still
  // does: prefers-reduced-motion holds the whole thing still.
  reduced.addEventListener('change', function (e) { running = !e.matches; });

  var rt;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(resize, 150); });

  window.heroAiMeadow = {
    get stems() { return stems; }, get flyers() { return flyers; },
    get ripples() { return ripples; }, get mouse() { return mouse; },
    rebuild: function () { resize(true); }
  };

  resize();
  requestAnimationFrame(frame);
})();
