/* ── Round 5 · infinite procedural star field ───────────────────────────────
   Rounds 3 and 4 built a fixed list of N stars at % positions. That list is
   the reason resizing restretches the sky: the stars are defined relative to
   the window, so changing the window redefines them.

   Here there is no list. A star's existence and position are a pure FUNCTION
   of world coordinates — tile (i, j) seeds a PRNG with a hash of i and j, and
   that PRNG produces the same stars every time it is asked. Scroll away and
   back, resize, reload: identical. Nothing is stored, so nothing can drift.

   DENSITY IS THE PARAMETER, NOT COUNT. In an infinite field "940 stars" is
   meaningless — 940 in what area? So the slider sets stars per megapixel, and
   the number on screen follows from how much window you have. That is exactly
   the property being asked for: a bigger window shows more stars at the same
   crowding, rather than the same stars spread thinner.

   ONE ELEMENT PER TILE. Each tile paints its stars as a stack of
   radial-gradients in a single background-image. Per-star divs would mean tens
   of thousands of nodes at the high density notches.
   -------------------------------------------------------------------------- */
(function () {
  "use strict";

  var TILE = 420;   /* world px per tile edge */
  var PAD = 64;     /* overdraw, ≥ the largest star's radius, so edge stars
                       spill across the cell boundary instead of being clipped */
  var MARGIN = 260; /* how far outside the viewport to keep tiles built */

  /* ── Slider notches ──────────────────────────────────────────────────────
     Density carried over from round 4's counts, converted at the 700x900
     (0.63 MP) pane those numbers were chosen on: 420 stars there is ~670/MP. */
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

  /* ── Deterministic hashing ───────────────────────────────────────────────
     Every random number in this file traces back to integer world coordinates
     through here. Math.random() anywhere would make the field un-revisitable. */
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

  /* Value noise: the density field for clustering. It has to be continuous
     across tile boundaries — a per-tile random density would make the tile
     grid plainly visible as patchwork — so it is sampled from a lattice much
     coarser than a tile and smoothly interpolated. */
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
    /* Two octaves so swells have swells, rather than one smooth blob scale. */
    var n = noise(x, y, k.scale) * 0.68 + noise(x, y, k.scale * 0.42) * 0.32;
    return BASELINE + k.amp * n;
  }

  /* ── Star appearance ─────────────────────────────────────────────────────
     Ported unchanged from round 4. The two shapes that matter were both found
     by looking rather than measuring: the falloff puts nearly all its energy
     inside the first quarter of the radius (a linear ramp renders shaded
     marbles with visible rims), and bloom is part of this gradient rather than
     a box-shadow (a shadow paints outside the border box, which starts well
     past where the star has faded — it drew a detached ring around every large
     star). */
  function hslRgb(h, s, l) {
    var c = (1 - Math.abs(2 * l - 1)) * s;
    var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    var m = l - c / 2;
    var t = [[c, x, 0], [x, c, 0], [0, c, x],
             [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h / 60) % 6];
    return Math.round((t[0] + m) * 255) + " " +
           Math.round((t[1] + m) * 255) + " " +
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

  function gradientFor(dBase, dDraw, hue, sat, peak, px, py) {
    var core = hslRgb(hue, Math.min(0.95, sat * 1.4), 0.72);
    var skirt = hslRgb(hue, Math.min(1.0, sat * 1.6), 0.66);
    var a0 = Math.min(1.0, 0.19 + 0.49 * peak);
    var bloom = dBase > 4.2;

    var stops = [[0.00, core, 1.00], [0.18, core, 0.90], [0.40, skirt, 0.42],
                 [0.68, skirt, 0.14], [1.16, skirt, bloom ? 0.075 : 0.04]];
    if (bloom) stops.push([2.00, skirt, 0.030], [3.50, skirt, 0.0]);
    else stops.push([2.00, skirt, 0.0]);

    var radius = dDraw * stops[stops.length - 1][0];
    var parts = [];
    for (var i = 0; i < stops.length; i++) {
      parts.push("rgb(" + stops[i][1] + "/" + (a0 * stops[i][2]).toFixed(3) +
                 ") " + (100 * stops[i][0] / stops[stops.length - 1][0]).toFixed(1) + "%");
    }
    return "radial-gradient(circle " + radius.toFixed(1) + "px at " +
           px.toFixed(1) + "px " + py.toFixed(1) + "px," + parts.join(",") + ")";
  }

  /* ── Tile construction ───────────────────────────────────────────────────*/
  function buildTile(i, j, opts) {
    var density = DENSITY[opts.density - 1];
    var sizeMul = SIZE[opts.size - 1];
    var k = CLUSTER[opts.cluster - 1];
    var r = rngFor(i, j);
    var perTile = density * (TILE * TILE) / 1e6;

    var pts = [];
    if (k.grid) {
      /* Jittered grid: one star per sub-cell. The only arrangement genuinely
         more uniform than random — random placement clumps by itself. */
      var side = Math.max(1, Math.round(Math.sqrt(perTile)));
      for (var gy = 0; gy < side; gy++) {
        for (var gx = 0; gx < side; gx++) {
          pts.push([(gx + r()) / side * TILE, (gy + r()) / side * TILE]);
        }
      }
    } else {
      /* Fractional counts are resolved by the tile's own hash rather than
         rounded, so density stays honest instead of quantising to whole stars
         per tile. */
      var want = Math.floor(perTile) + (r() < (perTile % 1) ? 1 : 0);
      if (k.amp) {
        /* Rejection sampling thins low-density regions, which would lower the
           average below the requested density — so oversample by the inverse
           of the expected acceptance rate to put the mean back. */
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

    var layers = [];
    for (var p = 0; p < pts.length; p++) {
      var dBase = D_LO + (D_HI - D_LO) * Math.pow(r(), 2.6);
      var hue = HUES[Math.floor(r() * HUES.length)];
      /* Colour and brightness come from the UNSCALED diameter, so the size
         slider is a pure visual scale and does not restyle the field. */
      var sat = Math.min(0.55, ramp(dBase, 0.10, 0.42, 0.85) * (0.75 + r() * 0.5));
      var peak = Math.min(1.0, ramp(dBase, 0.16, 1.0, 0.7) * (0.85 + r() * 0.25));
      layers.push(gradientFor(dBase, dBase * sizeMul, hue, sat, peak,
                              pts[p][0] + PAD, pts[p][1] + PAD));
    }

    var el = document.createElement("div");
    el.className = "tile";
    el.style.cssText =
      "left:" + (i * TILE - PAD) + "px;top:" + (j * TILE - PAD) + "px;" +
      "width:" + (TILE + PAD * 2) + "px;height:" + (TILE + PAD * 2) + "px;" +
      "background-image:" + layers.join(",");
    return el;
  }

  /* ── The viewport window onto the world ──────────────────────────────────*/
  function Field(host) {
    this.host = host;
    this.tiles = {};
    this.opts = { density: 3, cluster: 3, size: 3 };
    this.pending = false;
  }

  Field.prototype.clear = function () {
    this.host.innerHTML = "";
    this.tiles = {};
  };

  Field.prototype.setOpts = function (o) {
    this.opts = o;
    this.clear();          /* every tile's content depends on all three */
    this.update();
  };

  Field.prototype.update = function () {
    var top = window.scrollY - MARGIN;
    var bottom = window.scrollY + window.innerHeight + MARGIN;
    var right = (this.host.clientWidth || window.innerWidth) + MARGIN;

    var j0 = Math.floor(top / TILE), j1 = Math.floor(bottom / TILE);
    var i0 = Math.floor(-MARGIN / TILE), i1 = Math.floor(right / TILE);

    var live = {};
    for (var j = j0; j <= j1; j++) {
      for (var i = i0; i <= i1; i++) {
        var key = i + "," + j;
        live[key] = true;
        if (!this.tiles[key]) {
          var el = buildTile(i, j, this.opts);
          this.tiles[key] = el;
          this.host.appendChild(el);
        }
      }
    }
    /* Drop tiles that have scrolled out of range. They cost nothing to rebuild
       — they are a pure function of (i, j) — and keeping them would grow the
       document without bound on a long scroll. */
    for (var k2 in this.tiles) {
      if (!live[k2]) {
        this.host.removeChild(this.tiles[k2]);
        delete this.tiles[k2];
      }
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
    CLUSTER_LABELS: CLUSTER_LABELS
  };
})();
