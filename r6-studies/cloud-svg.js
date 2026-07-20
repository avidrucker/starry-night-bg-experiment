/* ── Round 6 · S1 · SVG turbulence cloud, three seeded colour layers ────────
   A backdrop that replaces the four tiled radial-gradients with SVG
   `feTurbulence` fractal noise.

   WHY THIS CAN BE GENUINELY NON-REPEATING, WHERE A TILED IMAGE CANNOT.
   feTurbulence's noise is a pure function of USER-SPACE coordinates — ask for
   the value at (12000, 3400) and you get the same answer no matter which
   element is being painted. So each tile renders an SVG whose viewBox is
   offset to that tile's own world position, and the noise flows across tile
   boundaries continuously. There is no lattice and no seam, for the same
   reason the star field has none: position is the input, not the output.
   Tiling an ordinary SVG would repeat exactly like the gradients do. The
   offset viewBox is the whole trick.

   THREE LAYERS, THREE SEEDS. One turbulence gives one shape tinted one
   colour, which reads as fog rather than as a nebula. Three independent
   fields — a broad violet mass, the green body, and a fine pale highlight —
   each with its own seed and its own base frequency, overlap into something
   with depth, because the colours do not coincide. Different seeds are what
   make them independent; the same seed at different frequencies would give
   three scaled copies of one shape.
   -------------------------------------------------------------------------- */
(function () {
  "use strict";

  var TILE = 840;
  var MARGIN = 140;

  /* NOTE FOR ANYONE REINTRODUCING A BLUR. There was a blur slider here, and it
     needed the rect drawn 140px larger than the viewBox on every side. A blur
     pulls in whatever lies past the edge of the shape being blurred, so with
     the rect flush to the tile every tile faded out at its own border and the
     grid reappeared as a lattice of soft seams — the exact artefact this
     backdrop exists to avoid, reintroduced by the control meant to soften it.
     With no blur there is no edge bleed, the rect can sit flush, and the
     rasterised area drops by 1.8x. Put the bleed back with the blur. */

  /* ── Slider notches ─────────────────────────────────────────────────────*/

  /* Feature size. Multiplies each layer's base frequency, so the three layers
     keep their relative scales — 1 is big soft masses, 5 is fine wisps. */
  var SCALE = [0.45, 0.68, 1.00, 1.50, 2.20];

  /* Octaves of detail. 1 is a smooth blob field; 5 adds structure down to
     1/16 the base scale, which reads as wispiness. Also the most expensive
     knob here — each octave is another pass of Perlin noise per pixel. */
  var DETAIL = [1, 2, 3, 4, 5];

  /* Cloud coverage. This is the constant term of the alpha row in each
     layer's colour matrix: alpha = gain * noise + offset, so a more negative
     offset clips more of the noise to transparent and leaves only the peaks.
     It controls how much of the frame is cloud rather than how bright it is. */
  var COVERAGE = [-0.62, -0.52, -0.42, -0.30, -0.16];

  /* Colour balance. Per-layer multipliers on each layer's base gain, so notch
     3 is exactly the hardcoded mix this started from and the default look is
     unchanged. One slider rather than three, because three independent gain
     sliders mostly produce combinations that read as "muddier" without the
     user being able to say which one did it. */
  var BALANCE = [
    [1.55, 0.45, 0.80],
    [1.25, 0.75, 0.90],
    [1.00, 1.00, 1.00],
    [0.65, 1.30, 1.10],
    [0.30, 1.60, 1.20]
  ];

  /* Brightness, deliberately ORTHOGONAL to coverage. Coverage moves the alpha
     threshold, so it controls how much of the frame is cloud; brightness
     scales the layer COLOURS, so it controls how strongly that cloud reads.
     Previously the two were welded together in the one control, which made
     "large faint masses" and "small intense wisps" both unreachable. */
  var BRIGHT = [0.55, 0.78, 1.00, 1.32, 1.75];

  var LABELS = {
    scale: ["vast", "broad", "medium", "fine", "wispy"],
    detail: ["smooth", "soft", "medium", "detailed", "intricate"],
    balance: ["violet", "violet-lean", "balanced", "green-lean", "green"],
    bright: ["dim", "low", "medium", "bright", "vivid"],
    coverage: ["sparse", "thin", "medium", "full", "dense"]
  };

  /* Base frequency and colour per layer. The violet sits on the largest scale
     so it reads as a mass behind everything; the pale highlight is finest and
     weakest, catching only the peaks of its own field. Seeds are arbitrary but
     must differ — that is what makes the three shapes independent. */
  var LAYERS = [
    { name: "violet", rgb: [56, 30, 98], freq: 0.00072, seedOff: 0, gain: 1.05 },
    { name: "green", rgb: [14, 84, 62], freq: 0.00110, seedOff: 137, gain: 1.30 },
    { name: "pale", rgb: [168, 206, 212], freq: 0.00195, seedOff: 941, gain: 0.55 }
  ];

  var DEFAULT_SEED = 3;

  function layerFilter(L, opts, idx) {
    var freq = (L.freq * SCALE[opts.scale - 1]).toFixed(6);
    /* Slightly anisotropic — equal x and y frequencies give noise that reads
       as subtly square. Stretching it horizontally suits a sky. */
    var fy = (L.freq * SCALE[opts.scale - 1] * 1.35).toFixed(6);
    var off = COVERAGE[opts.coverage - 1];
    var bright = BRIGHT[opts.bright - 1];
    var gain = L.gain * BALANCE[opts.balance - 1][idx];

    /* Brightness scales the colour, not the alpha — values past 255 simply
       clamp, which reads as the cloud saturating rather than spreading. */
    var c = [
      Math.min(255, L.rgb[0] * bright),
      Math.min(255, L.rgb[1] * bright),
      Math.min(255, L.rgb[2] * bright)
    ];

    /* One base seed derives all three, so a single number reproduces a whole
       sky. The offsets are large and unequal because seeds a few apart can
       give visibly related fields. */
    var seed = (opts.seed + L.seedOff) % 100000;

    /* Flat colour, alpha driven by the noise's red channel: each output row
       takes its first coefficient from input R, so rows R/G/B are constants
       and row A is gain*R + offset. Flat colour layers composite far more
       predictably than three independently-tinted noises. */
    var m = "0 0 0 0 " + (c[0] / 255).toFixed(4) + "  " +
            "0 0 0 0 " + (c[1] / 255).toFixed(4) + "  " +
            "0 0 0 0 " + (c[2] / 255).toFixed(4) + "  " +
            gain.toFixed(3) + " 0 0 0 " + off.toFixed(3);

    return '<feTurbulence type="fractalNoise" baseFrequency="' + freq + ' ' + fy +
           '" numOctaves="' + DETAIL[opts.detail - 1] + '" seed="' + seed +
           '" result="n' + idx + '"/>' +
           '<feColorMatrix in="n' + idx + '" type="matrix" values="' + m +
           '" result="c' + idx + '"/>';
  }

  function svgFor(i, j, opts) {
    var x = i * TILE, y = j * TILE;
    var chain = "", merge = "";
    for (var k = 0; k < LAYERS.length; k++) {
      chain += layerFilter(LAYERS[k], opts, k);
      merge += '<feMergeNode in="c' + k + '"/>';
    }
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + TILE + '" height="' + TILE + '" ' +
      'viewBox="' + x + ' ' + y + ' ' + TILE + ' ' + TILE + '">' +
      '<filter id="f" x="-8%" y="-8%" width="116%" height="116%" ' +
      'color-interpolation-filters="sRGB">' +
      chain +
      '<feMerge>' + merge + '</feMerge>' +
      '</filter>' +
      '<rect x="' + x + '" y="' + y + '" width="' + TILE +
      '" height="' + TILE + '" filter="url(#f)"/>' +
      '</svg>';

    return 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) + '")';
  }

  function Svg(host) {
    this.host = host;
    this.tiles = {};
    this.opts = { scale: 3, detail: 2, coverage: 2, balance: 3, bright: 3,
                  seed: DEFAULT_SEED };
    this.pending = false;
    this.active = false;
  }

  Svg.prototype.clear = function () {
    this.host.innerHTML = "";
    this.tiles = {};
  };

  Svg.prototype.setActive = function (on) {
    this.active = on;
    if (!on) this.clear();
    else this.update();
  };

  Svg.prototype.setOpts = function (o) {
    this.opts = o;
    this.clear();          /* every tile's image depends on all four */
    this.update();
  };

  Svg.prototype.update = function () {
    if (!this.active) return;
    var top = window.scrollY - MARGIN;
    var bottom = window.scrollY + window.innerHeight + MARGIN;
    var right = (this.host.clientWidth || window.innerWidth) + MARGIN;

    var j0 = Math.max(0, Math.floor(top / TILE));
    var j1 = Math.floor(bottom / TILE);
    var i1 = Math.floor(right / TILE);

    var live = {};
    for (var j = j0; j <= j1; j++) {
      for (var i = 0; i <= i1; i++) {
        var key = i + "," + j;
        live[key] = true;
        if (!this.tiles[key]) {
          var el = document.createElement("div");
          el.className = "tile";
          el.style.cssText =
            "left:" + (i * TILE) + "px;top:" + (j * TILE) + "px;" +
            "width:" + TILE + "px;height:" + TILE + "px;" +
            "background-image:" + svgFor(i, j, this.opts);
          this.tiles[key] = el;
          this.host.appendChild(el);
        }
      }
    }
    for (var k in this.tiles) {
      if (!live[k]) {
        this.host.removeChild(this.tiles[k]);
        delete this.tiles[k];
      }
    }
  };

  Svg.prototype.schedule = function () {
    var self = this;
    if (this.pending) return;
    this.pending = true;
    requestAnimationFrame(function () {
      self.pending = false;
      self.update();
    });
  };

  window.__cloudSvg = {
    Svg: Svg, TILE: TILE, LAYERS: LAYERS, LABELS: LABELS,
    SCALE: SCALE, DETAIL: DETAIL, COVERAGE: COVERAGE,
    BALANCE: BALANCE, BRIGHT: BRIGHT, DEFAULT_SEED: DEFAULT_SEED
  };
})();
