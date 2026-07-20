/* ── Round 6 · the same field, rasterised instead of layered ────────────────
   Round 5 was correct and unusably slow: ~2.7fps on a scroll, with p90 frames
   at 172ms. The cause was not the star count and not the DOM — generating
   every star in the field costs 40ms of JavaScript, once.

   The cause was that a CSS `background-image` layer is evaluated across the
   WHOLE element box. A star with a 20px radius still cost a full 548x548
   tile's worth of pixel work, because the browser must composite that layer
   over the entire box to discover it is transparent everywhere else. At the
   middle density notch in a 1280x537 window that was 3,980 gradients over a
   300k-pixel box each: 1.2 BILLION pixel-gradient evaluations per repaint, of
   which ~98% produced nothing.

   Here each tile is a <canvas>, rasterised once at build time. A canvas
   gradient only touches the rect you fill, so cost becomes proportional to the
   area of the STARS rather than the area of the TILE, and the result is a
   bitmap — which is the one thing a compositor is genuinely good at.

   THE GENERATION CODE BELOW IS UNCHANGED FROM ROUND 5, DELIBERATELY, DOWN TO
   THE ORDER OF THE rng() CALLS. Star positions, sizes, hues and brightnesses
   come out of the same PRNG in the same sequence, so round 6 draws the exact
   same sky as round 5. Only the rendering differs. That is what makes an A/B
   meaningful: you cannot validate a rewrite against a moving target.
   -------------------------------------------------------------------------- */
(function () {
  "use strict";

  /* TILE stays 420 for the A/B. Under CSS gradients paint cost scaled as
     TILE^2, so shrinking it was a real (if partial) mitigation. Under canvas
     that pressure is gone and the optimum inverts — bigger tiles amortise the
     fixed PAD overdraw ring and cut the per-canvas overhead. Worth raising to
     ~700 once round 6 is confirmed identical, but not before: changing TILE
     re-seeds every tile and produces a DIFFERENT (statistically identical)
     field, which would make the comparison meaningless. */
  var TILE = 420;
  var PAD = 64;

  /* Read-ahead past the viewport edge. Was 260 in round 5 — more than half a
     tile, which routinely bought a whole extra row and column of tiles for a
     few pixels of benefit. PAD already guarantees a star straddling a cell
     boundary is drawn by its neighbour, so MARGIN only needs to cover "brought
     into view by a resize before the next rAF", and 140 does that. */
  var MARGIN = 140;

  /* Build budget per frame. The 262ms worst frame in round 5 was one update()
     building every newly-visible tile in a single go. Lowering total work does
     not fix that — spreading it does. */
  var BUDGET_MS = 6;

  /* ── Twinkle by phase layers ─────────────────────────────────────────────
     Stars are baked into tile bitmaps, which is the whole reason this round is
     fast. Animating a star's brightness by REDRAWING its tile would throw that
     away: a tile costs ~4ms to build, so refreshing a dozen of them even ten
     times a second is roughly half a CPU.

     Instead each tile is split across PHASES canvases and every star is
     assigned to one of them. Layer 0 never animates; layers 1..n get the same
     CSS opacity animation at evenly staggered delays. Nothing is ever redrawn
     — the compositor fades whole layers, which is close to free — and because
     the stars in a layer are scattered rather than adjacent, the eye does not
     notice that they share a phase.

     The cost is memory: PHASES canvases per tile instead of one. Layers with
     no stars in a given tile are skipped, which claws back a good part of it
     at low density. */
  var PHASES = 5;   /* 1 static + 4 animated */

  var DENSITY = [670, 1020, 1490, 2220, 3180];
  var SIZE = [0.30, 0.44, 0.62, 0.80, 1.00];
  var CLUSTER = [
    { amp: 0.0, grid: true },
    { amp: 0.0 },
    { amp: 1.0, scale: 1500 },
    { amp: 2.4, scale: 1500 },
    { amp: 4.2, scale: 1050 }
  ];
  var CLUSTER_LABELS = ["uniform grid", "random", "gentle swells",
                        "clumped", "very clumped"];
  var BASELINE = 0.52;

  /* ── Deterministic hashing · verbatim from round 5 ───────────────────────*/
  function hash(x, y, k) {
    var h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^
            Math.imul(k | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function rngFor(i, j) {
    var a = (Math.imul(i, 374761393) ^ Math.imul(j, 668265263)) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function smooth(t) { return t * t * (3 - 2 * t); }

  function noise(x, y, scale) {
    var fx = x / scale, fy = y / scale;
    var ix = Math.floor(fx), iy = Math.floor(fy);
    var tx = smooth(fx - ix), ty = smooth(fy - iy);
    var a = hash(ix, iy, 1), b = hash(ix + 1, iy, 1);
    var c = hash(ix, iy + 1, 1), d = hash(ix + 1, iy + 1, 1);
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  }

  function densityAt(x, y, k) {
    if (!k.amp) return 1;
    var n = noise(x, y, k.scale) * 0.68 + noise(x, y, k.scale * 0.42) * 0.32;
    return BASELINE + k.amp * n;
  }

  function hslRgb(h, s, l) {
    var c = (1 - Math.abs(2 * l - 1)) * s;
    var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    var m = l - c / 2;
    var t = [[c, x, 0], [x, c, 0], [0, c, x],
             [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h / 60) % 6];
    return Math.round((t[0] + m) * 255) + "," +
           Math.round((t[1] + m) * 255) + "," +
           Math.round((t[2] + m) * 255);
  }

  var HUES = [];
  (function () {
    var spec = [[158, 9], [186, 7], [212, 6], [88, 5], [44, 3], [330, 2], [268, 1]];
    for (var i = 0; i < spec.length; i++) {
      for (var j = 0; j < spec[i][1]; j++) HUES.push(spec[i][0]);
    }
  })();

  var D_LO = 1.6, D_HI = 11.0;

  function ramp(d, lo, hi, pow) {
    var t = Math.max(0, Math.min(1, (d - D_LO) / (D_HI - D_LO)));
    return lo + (hi - lo) * Math.pow(t, pow);
  }

  /* ── Sprite cache ────────────────────────────────────────────────────────
     A star's appearance has only four inputs: hue, saturation, peak
     brightness, and drawn radius. Of those, PEAK IS FREE — it enters the round
     5 gradient as `a0`, a single multiplier applied uniformly to every stop's
     alpha, and `globalAlpha` does exactly that at composite time. Because both
     CSS and canvas interpolate gradients in premultiplied space, scaling every
     stop's alpha by k and scaling the composite by k are the same operation.
     So brightness costs nothing to vary and is not part of the key.

     That leaves hue (7 distinct values), saturation and radius, both
     quantised. Sprites are baked LAZILY at the exact quantised radius and
     blitted 1:1 — never scaled. A pre-baked atlas at fixed sizes would have to
     rescale, and canvas downscaling is a bilinear sample of adjacent texels
     rather than a box filter: shrinking an 80px sprite to the 2px dots that
     make up most of this field would eat the bright core and change the
     field's whole exposure. 1:1 blits cannot.

     Fractional POSITION is still preserved — drawImage at a fractional offset
     on an unscaled image is a 2x2 tent filter, which is the correct
     resampling for a pure translation. */
  var sprites = {};
  var spriteCount = 0;

  /* Finer steps where stars are small, because that is where a fixed step is
     proportionally largest — and small stars are the overwhelming majority. */
  function quantR(r) {
    if (r < 2) return Math.max(0.125, Math.round(r * 8) / 8);
    if (r < 4) return Math.round(r * 4) / 4;
    if (r < 16) return Math.round(r * 2) / 2;
    return Math.round(r);
  }

  function sprite(hue, satQ, radius, bloom) {
    var key = hue + "|" + satQ + "|" + radius + "|" + (bloom ? 1 : 0);
    var s = sprites[key];
    if (s) return s;

    var core = hslRgb(hue, Math.min(0.95, satQ * 1.4), 0.72);
    var skirt = hslRgb(hue, Math.min(1.0, satQ * 1.6), 0.66);

    /* Same falloff as every round since 3: nearly all the energy inside the
       first quarter of the radius. A linear ramp renders shaded marbles with
       visible rims. Bloom is part of the gradient rather than a shadow. */
    var stops = [[0.00, core, 1.00], [0.18, core, 0.90], [0.40, skirt, 0.42],
                 [0.68, skirt, 0.14], [1.16, skirt, bloom ? 0.075 : 0.04]];
    if (bloom) stops.push([2.00, skirt, 0.030], [3.50, skirt, 0.0]);
    else stops.push([2.00, skirt, 0.0]);
    var last = stops[stops.length - 1][0];

    var size = 2 * Math.ceil(radius + 1);
    var c = document.createElement("canvas");
    c.width = c.height = size;
    var g = c.getContext("2d");
    var mid = size / 2;

    var grad = g.createRadialGradient(mid, mid, 0, mid, mid, radius);
    for (var i = 0; i < stops.length; i++) {
      grad.addColorStop(stops[i][0] / last,
                        "rgba(" + stops[i][1] + "," + stops[i][2] + ")");
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);

    s = { c: c, mid: mid };
    sprites[key] = s;
    spriteCount++;
    return s;
  }

  /* ── Canvas pool ─────────────────────────────────────────────────────────
     The field destroys and rebuilds tiles constantly by design, and allocating
     an 548x548 backing store is not free. Recycled canvases are cleared and
     reused rather than garbage. */
  var pool = [];
  var CSIZE = TILE + PAD * 2;

  function takeCanvas() {
    var c = pool.pop();
    if (!c) {
      c = document.createElement("canvas");
      /* Backing store pinned to CSS pixels — deliberately NOT scaled by
         devicePixelRatio. On a retina screen that would quadruple every pixel
         of this work, and these are soft, round, noisy shapes with no edges
         that reward the extra samples. */
      c.width = CSIZE;
      c.height = CSIZE;
      c.className = "tile";
      c.style.width = CSIZE + "px";
      c.style.height = CSIZE + "px";
    }
    return c;
  }

  function releaseCanvas(c) {
    c.getContext("2d").clearRect(0, 0, CSIZE, CSIZE);
    if (pool.length < 48) pool.push(c);
  }

  /* ── Tile construction ───────────────────────────────────────────────────
     Point generation is verbatim round 5. Do not reorder the rng() calls. */
  function buildTile(i, j, opts) {
    var density = DENSITY[opts.density - 1];
    var sizeMul = SIZE[opts.size - 1];
    var k = CLUSTER[opts.cluster - 1];
    var r = rngFor(i, j);
    var perTile = density * (TILE * TILE) / 1e6;

    var pts = [];
    if (k.grid) {
      var side = Math.max(1, Math.round(Math.sqrt(perTile)));
      for (var gy = 0; gy < side; gy++) {
        for (var gx = 0; gx < side; gx++) {
          pts.push([(gx + r()) / side * TILE, (gy + r()) / side * TILE]);
        }
      }
    } else {
      var want = Math.floor(perTile) + (r() < (perTile % 1) ? 1 : 0);
      if (k.amp) {
        var dmax = BASELINE + k.amp;
        var accept = (BASELINE + k.amp * 0.5) / dmax;
        var tries = Math.ceil(want / accept);
        for (var t = 0; t < tries && pts.length < want * 2; t++) {
          var cx = r() * TILE, cy = r() * TILE;
          if (r() < densityAt(i * TILE + cx, j * TILE + cy, k) / dmax) {
            pts.push([cx, cy]);
          }
        }
      } else {
        for (var u = 0; u < want; u++) pts.push([r() * TILE, r() * TILE]);
      }
    }

    /* Attributes are drawn in the same order as round 5 so the sequence of
       rng() values each star receives is identical. */
    var stars = [];
    for (var p = 0; p < pts.length; p++) {
      var dBase = D_LO + (D_HI - D_LO) * Math.pow(r(), 2.6);
      var hue = HUES[Math.floor(r() * HUES.length)];
      var sat = Math.min(0.55, ramp(dBase, 0.10, 0.42, 0.85) * (0.75 + r() * 0.5));
      var peak = Math.min(1.0, ramp(dBase, 0.16, 1.0, 0.7) * (0.85 + r() * 0.25));
      var bloom = dBase > 4.2;
      /* Derived from a hash of (tile, star index) rather than from r(), so
         adding twinkle does not consume a random number and shift every
         subsequent star's colour and size. The field you tuned stays the
         field you tuned. */
      var hp = hash(i * 7919 + p, j, 101);
      var phase = hash(i * 6271 + p, j, 202) < opts.share
        ? 1 + Math.floor(hp * (PHASES - 1))
        : 0;
      stars.push({
        phase: phase < 1 ? 0 : (phase > PHASES - 1 ? PHASES - 1 : phase),
        x: pts[p][0] + PAD,
        y: pts[p][1] + PAD,
        hue: hue,
        satQ: Math.round(sat * 48) / 48,
        radius: quantR(dBase * sizeMul * (bloom ? 3.5 : 2.0)),
        alpha: Math.min(1.0, 0.19 + 0.49 * peak),
        bloom: bloom
      });
    }

    /* One canvas per phase that actually has stars in this tile. */
    var out = new Array(PHASES);
    var ctx = new Array(PHASES);
    for (var s = stars.length - 1; s >= 0; s--) {
      var st = stars[s];
      var ph = st.phase;
      if (!out[ph]) {
        var c = takeCanvas();
        c.style.left = (i * TILE - PAD) + "px";
        c.style.top = (j * TILE - PAD) + "px";
        out[ph] = c;
        ctx[ph] = c.getContext("2d");
      }
      var sp = sprite(st.hue, st.satQ, st.radius, st.bloom);
      ctx[ph].globalAlpha = st.alpha;
      ctx[ph].drawImage(sp.c, st.x - sp.mid, st.y - sp.mid);
    }
    for (var q = 0; q < PHASES; q++) if (ctx[q]) ctx[q].globalAlpha = 1;

    return out;
  }

  /* ── The viewport window onto the world ──────────────────────────────────*/
  function Field(host) {
    this.host = host;
    this.tiles = {};
    this.queue = [];
    this.queued = {};
    this.opts = { density: 3, cluster: 3, size: 3, share: 0.55 };
    this.pending = false;
    this.pumping = false;

    /* One container per phase. Layer 0 is static; 1..n carry the animation,
       staggered by --ph so they do not all dip together. */
    this.layers = [];
    for (var p = 0; p < PHASES; p++) {
      var d = document.createElement("div");
      d.className = p === 0 ? "phase" : "phase tw";
      d.style.setProperty("--ph", String(p - 1));
      host.appendChild(d);
      this.layers.push(d);
    }
  }

  Field.prototype.dropTile = function (key) {
    var arr = this.tiles[key];
    for (var p = 0; p < arr.length; p++) {
      if (arr[p]) {
        this.layers[p].removeChild(arr[p]);
        releaseCanvas(arr[p]);
      }
    }
    delete this.tiles[key];
  };

  Field.prototype.clear = function () {
    for (var k in this.tiles) this.dropTile(k);
    this.tiles = {};
    this.queue = [];
    this.queued = {};
  };

  Field.prototype.setOpts = function (o) {
    this.opts = o;
    this.clear();
    this.update();
  };

  Field.prototype.update = function () {
    var top = window.scrollY - MARGIN;
    var bottom = window.scrollY + window.innerHeight + MARGIN;
    var right = (this.host.clientWidth || window.innerWidth) + MARGIN;

    /* Clamped at 0 on both axes. Round 5 did not clamp, so `floor(-MARGIN /
       TILE)` was -1 and it permanently built a column of tiles at negative x
       — off the left edge of the world, where you cannot scroll and nothing
       can ever be seen — plus, at scrollY 0, an entire row above the top of
       the document. At 1600x900 that was 9 of 24 tiles, 37% of the work,
       rendering the unreachable. */
    var j0 = Math.max(0, Math.floor(top / TILE));
    var j1 = Math.floor(bottom / TILE);
    var i0 = 0;
    var i1 = Math.floor(right / TILE);
    var jc = (j0 + j1) / 2;

    var live = {};
    var want = [];
    for (var j = j0; j <= j1; j++) {
      for (var i = i0; i <= i1; i++) {
        var key = i + "," + j;
        live[key] = true;
        if (!this.tiles[key] && !this.queued[key]) {
          want.push([Math.abs(j - jc), i, j, key]);
        }
      }
    }
    /* Nearest-to-centre first, so what you are actually looking at fills in
       before what is out past the margin. */
    want.sort(function (a, b) { return a[0] - b[0]; });
    for (var w = 0; w < want.length; w++) {
      this.queue.push(want[w]);
      this.queued[want[w][3]] = true;
    }

    for (var k2 in this.tiles) {
      if (!live[k2]) this.dropTile(k2);
    }
    /* Drop anything queued that scrolled back out before it was ever built. */
    this.queue = this.queue.filter(function (q) {
      if (live[q[3]]) return true;
      delete this.queued[q[3]];
      return false;
    }, this);

    this.pump();
  };

  Field.prototype.pump = function () {
    var self = this;
    var t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < BUDGET_MS) {
      var q = this.queue.shift();
      delete this.queued[q[3]];
      var arr = buildTile(q[1], q[2], this.opts);
      this.tiles[q[3]] = arr;
      for (var p = 0; p < arr.length; p++) {
        if (arr[p]) this.layers[p].appendChild(arr[p]);
      }
    }
    if (this.queue.length && !this.pumping) {
      this.pumping = true;
      requestAnimationFrame(function () {
        self.pumping = false;
        self.pump();
      });
    }
  };

  Field.prototype.schedule = function () {
    var self = this;
    if (this.pending) return;
    this.pending = true;
    requestAnimationFrame(function () {
      self.pending = false;
      self.update();
    });
  };

  window.__starField = {
    Field: Field,
    TILE: TILE,
    DENSITY: DENSITY, SIZE: SIZE, CLUSTER: CLUSTER,
    CLUSTER_LABELS: CLUSTER_LABELS,
    PHASES: PHASES,
    stats: function () {
      return { sprites: spriteCount, pooled: pool.length };
    }
  };
})();
