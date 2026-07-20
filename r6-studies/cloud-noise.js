/* ── Round 6 · non-repeating cloud modulation ───────────────────────────────
   WHY THE COPRIME-PRIME TRICK WAS NOT ENOUGH. The cloud sheets tile four
   radial-gradients on pairwise-coprime prime sizes (677, 881, 1151, 1531), on
   the theory that the composite only realigns at their least common multiple,
   millions of pixels away. That is true, and it is not what the eye does. Each
   LAYER is still individually periodic — one blob every 677px, forever — and
   the eye locks onto a single layer's lattice rather than the composite's. At
   100% zoom barely one period is on screen so there is nothing to compare
   against; zoom out until two or three periods are visible at once and it
   reads as wallpaper immediately.

   So this layer adds what the gradients structurally cannot: modulation with
   NO period at all. It is the same hash-seeded value noise that drives star
   clustering, sampled at world coordinates, so it never repeats at any zoom.
   The gradient stack underneath keeps doing its job — it carries the colour
   grade and the broad composition — and this only has to break up the lattice.

   THE BLUR IS FREE. The noise is evaluated on a coarse grid (24 samples across
   a 420px tile, so one sample per ~17px) into a tiny ImageData, which is then
   drawn upscaled. Bilinear filtering during that upscale IS the blur, and it
   costs one drawImage. Evaluating noise per-pixel and then blurring would be
   ~300x the work for a softer result.
   -------------------------------------------------------------------------- */
(function () {
  "use strict";

  var TILE = 420;
  var MARGIN = 140;
  var N = 24;                 /* noise samples across a tile edge */
  var STEP = TILE / N;

  /* ZERO-MEAN, NOT ADDITIVE. The first version painted translucent teal over
     the field with source-over. It broke the repetition and it also lifted the
     blacks and flattened the grade, because a translucent layer over
     everything can only ever ADD — it raises the floor by its own average.

     So the layer is now mid-grey modulation composited with `soft-light`
     (see base6.css). Mid-grey is the identity for soft-light: lighter noise
     brightens, darker noise darkens, and the average is left where it was.
     Colour comes from the gradients underneath, as it should — this layer only
     needs to supply non-repeating LUMINANCE structure to break up the lattice,
     and taking colour out of it removes any risk of a cast. */
  var AMP = 0.45;    /* modulation depth; under overlay this maps to a
                        multiplier of roughly (1-AMP)..(1+AMP) on the backdrop */
  var ALPHA = 0.9;   /* layer opacity */

  /* Same hash and value noise as the star field, so the cloud and the star
     clustering are drawn from one coherent underlying field. */
  function hash(x, y, k) {
    var h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^
            Math.imul(k | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function smooth(t) { return t * t * (3 - 2 * t); }

  function noise(x, y, scale, k) {
    var fx = x / scale, fy = y / scale;
    var ix = Math.floor(fx), iy = Math.floor(fy);
    var tx = smooth(fx - ix), ty = smooth(fy - iy);
    var a = hash(ix, iy, k), b = hash(ix + 1, iy, k);
    var c = hash(ix, iy + 1, k), d = hash(ix + 1, iy + 1, k);
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  }

  /* Three octaves. The largest is deliberately bigger than the largest
     gradient tile (1531px) so the swells it creates cross several periods of
     the pattern being masked — modulation finer than the thing it is hiding
     would just add texture without disrupting the repeat. */
  function fbm(x, y) {
    return noise(x, y, 1900, 11) * 0.55 +
           noise(x, y, 820, 12) * 0.30 +
           noise(x, y, 360, 13) * 0.15;
  }

  var pool = [];

  function takeCanvas() {
    var c = pool.pop();
    if (!c) {
      c = document.createElement("canvas");
      c.width = TILE;
      c.height = TILE;
      c.className = "tile";
      c.style.width = TILE + "px";
      c.style.height = TILE + "px";
    }
    return c;
  }

  function buildTile(i, j) {
    var el = takeCanvas();
    el.style.left = (i * TILE) + "px";
    el.style.top = (j * TILE) + "px";

    /* Sampled with a one-cell border on every side. Without it the upscale
       would clamp to the edge texel, flattening a ~9px band at every tile
       boundary into a constant — a seam, which is precisely the artefact this
       layer exists to avoid creating. The border cells are sampled OUTSIDE the
       tile and land outside it after the offset draw, so interpolation across
       a boundary uses the neighbour's values and matches exactly. */
    var S = N + 2;
    var src = document.createElement("canvas");
    src.width = src.height = S;
    var sctx = src.getContext("2d");
    var img = sctx.createImageData(S, S);
    var d = img.data;

    for (var y = 0; y < S; y++) {
      var wy = j * TILE + (y - 0.5) * STEP;
      for (var x = 0; x < S; x++) {
        var wx = i * TILE + (x - 0.5) * STEP;
        /* fbm returns roughly 0..1 centred near 0.5; re-centre on mid-grey so
           the average pixel is the soft-light identity and the grade below is
           left alone on average. */
        var n = fbm(wx, wy);
        var v = 128 + (n - 0.5) * 2 * AMP * 127;
        var o = (y * S + x) * 4;
        d[o] = d[o + 1] = d[o + 2] = v < 0 ? 0 : v > 255 ? 255 : v;
        d[o + 3] = 255 * ALPHA;
      }
    }
    sctx.putImageData(img, 0, 0);

    var g = el.getContext("2d");
    g.clearRect(0, 0, TILE, TILE);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    /* Source pixel k's centre must land at local (k - 0.5) * STEP. Solving for
       the destination rect gives width (N+2)*STEP at offset -STEP. */
    g.drawImage(src, 0, 0, S, S, -STEP, -STEP, S * STEP, S * STEP);

    return el;
  }

  function Clouds(host) {
    this.host = host;
    this.tiles = {};
    this.name = "c2";
    this.pending = false;
  }

  Clouds.prototype.clear = function () {
    for (var k in this.tiles) {
      this.host.removeChild(this.tiles[k]);
      if (pool.length < 48) pool.push(this.tiles[k]);
    }
    this.tiles = {};
  };

  /* Kept even though the modulation is now colourless: the backdrop buttons
     call it, and which sheet is active may yet matter for tuning AMP. */
  Clouds.prototype.setBackdrop = function (name) {
    if (this.name === name) return;
    this.name = name;
  };

  Clouds.prototype.update = function () {
    var top = window.scrollY - MARGIN;
    var bottom = window.scrollY + window.innerHeight + MARGIN;
    var right = (this.host.clientWidth || window.innerWidth) + MARGIN;

    /* Clamped at 0 on both axes, same as the star field — tiles at negative
       world coordinates can never be scrolled to. */
    var j0 = Math.max(0, Math.floor(top / TILE));
    var j1 = Math.floor(bottom / TILE);
    var i1 = Math.floor(right / TILE);

    var live = {};
    for (var j = j0; j <= j1; j++) {
      for (var i = 0; i <= i1; i++) {
        var key = i + "," + j;
        live[key] = true;
        if (!this.tiles[key]) {
          var el = buildTile(i, j);
          this.tiles[key] = el;
          this.host.appendChild(el);
        }
      }
    }
    for (var k in this.tiles) {
      if (!live[k]) {
        this.host.removeChild(this.tiles[k]);
        if (pool.length < 48) pool.push(this.tiles[k]);
        delete this.tiles[k];
      }
    }
  };

  Clouds.prototype.schedule = function () {
    var self = this;
    if (this.pending) return;
    this.pending = true;
    requestAnimationFrame(function () {
      self.pending = false;
      self.update();
    });
  };

  window.__cloudNoise = { Clouds: Clouds };
})();
