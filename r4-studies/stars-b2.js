/* ── Round 4 · B2 star field, parameterised ─────────────────────────────────
   A port of round 3's B2 (the bloom variant) from gen_r3.py into a runtime
   builder, so count / clustering / size can be moved with sliders instead of
   regenerated. Round 3 baked 378 fixed stars into a file; 125 slider
   combinations cannot be baked, so the generator has to run in the browser.

   Deterministic: the PRNG is seeded, so the same slider positions always give
   the same field. Without that, every slider nudge would reshuffle the entire
   sky and you would have no idea whether you were seeing the parameter change
   or just a different random draw.

   Nothing here animates.
   -------------------------------------------------------------------------- */
(function () {
  "use strict";

  /* mulberry32 — small, fast, and good enough that clusters look accidental.
     Math.random() would defeat the whole point of a comparison tool. */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ── Slider notches ──────────────────────────────────────────────────────
     Recentred after looking at the first lab: many more stars, much smaller.
     Round 3's B2 (420 stars at 1x) is no longer the middle — it is now the LOW
     end of count and the HIGH end of size. */
  var COUNT = [420, 640, 940, 1400, 2000];
  var SIZE = [0.30, 0.44, 0.62, 0.80, 1.00];

  /* Clustering. Notch 3 is unchanged, notch 2 and notch 4 are the old notch 1
     and notch 5, and both ends now reach past where the slider used to stop.
     `amp` scales the density swells; `sigma` narrows them.

     Notch 1 needed a direction that does not exist on a simple amplitude
     scale. Amplitude 0 is not "even" — it is RANDOM, and random placement
     produces plenty of accidental clumps all by itself. So notch 1 abandons
     rejection sampling entirely for a jittered grid: one star per cell at a
     random offset within it. That is the only thing genuinely more uniform
     than random, and it is what "less clustered than even" has to mean. */
  var CLUSTER = [
    { amp: 0.0, sigma: 1.0, grid: true },
    { amp: 0.0, sigma: 1.0 },
    { amp: 1.0, sigma: 1.0 },
    { amp: 2.4, sigma: 1.0 },
    { amp: 4.2, sigma: 0.70 }
  ];

  var LABELS = ["low", "med-low", "medium", "med-high", "high"];
  var CLUSTER_LABELS = ["uniform grid", "random", "gentle swells",
                        "clumped", "very clumped"];

  /* Three broad overlapping swells, sigma ~0.4 of the field. r2-03 used five
     at sigma 0.105 and every cluster read as a countable blob. */
  var DRIFT = [
    [0.30, 0.62, 0.42, 0.55],
    [0.74, 0.34, 0.38, 0.45],
    [0.52, 0.86, 0.45, 0.38]
  ];
  var BASELINE = 0.52;

  function densityAt(x, y, k) {
    var d = BASELINE;
    for (var i = 0; i < DRIFT.length; i++) {
      var c = DRIFT[i], dx = x - c[0], dy = y - c[1], sg = c[2] * k.sigma;
      d += c[3] * k.amp * Math.exp(-(dx * dx + dy * dy) / (2 * sg * sg));
    }
    return d;
  }

  function densityMax(k) {
    var m = 0;
    for (var i = 0; i <= 40; i++) {
      for (var j = 0; j <= 40; j++) {
        m = Math.max(m, densityAt(i / 40, j / 40, k));
      }
    }
    return m;
  }

  function hslRgb(h, s, l) {
    var c = (1 - Math.abs(2 * l - 1)) * s;
    var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    var m = l - c / 2;
    var t = [[c, x, 0], [x, c, 0], [0, c, x],
             [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h / 60) % 6];
    return [Math.round((t[0] + m) * 255),
            Math.round((t[1] + m) * 255),
            Math.round((t[2] + m) * 255)];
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

  /* One star. Stop radii are in units of the nominal diameter, so bloom just
     extends the list while the core keeps its absolute size.

     Two shapes matter here and both were found by looking, not measuring:
     the falloff must put nearly all its energy inside the first quarter of the
     radius (a linear ramp renders shaded marbles with visible rims), and the
     bloom must be part of this gradient rather than a box-shadow (a shadow is
     painted outside the border box, which starts well past where the star has
     already faded — it drew a detached ring around every large star). */
  function starStyle(dBase, dDraw, hue, sat, peak, bloom) {
    var core = hslRgb(hue, Math.min(0.95, sat * 1.4), 0.72);
    var skirt = hslRgb(hue, Math.min(1.0, sat * 1.6), 0.66);
    var a0 = Math.min(1.0, 0.19 + 0.49 * peak);
    var c = core[0] + " " + core[1] + " " + core[2];
    var k = skirt[0] + " " + skirt[1] + " " + skirt[2];

    var stops = [[0.00, c, 1.00], [0.18, c, 0.90], [0.40, k, 0.42],
                 [0.68, k, 0.14], [1.16, k, bloom ? 0.075 : 0.04]];
    if (bloom) stops.push([2.00, k, 0.030], [3.50, k, 0.0]);
    else stops.push([2.00, k, 0.0]);

    var boxR = stops[stops.length - 1][0];
    var parts = [];
    for (var i = 0; i < stops.length; i++) {
      parts.push("rgb(" + stops[i][1] + "/" + (a0 * stops[i][2]).toFixed(3) +
                 ") " + (100 * stops[i][0] / boxR).toFixed(1) + "%");
    }
    return {
      box: dDraw * boxR * 2,
      bg: "radial-gradient(circle," + parts.join(",") + ")"
    };
  }

  function build(host, opts) {
    var n = COUNT[opts.count - 1];
    var sizeMul = SIZE[opts.size - 1];
    var k = CLUSTER[opts.cluster - 1];
    var dmax = densityMax(k);
    var r = rng(31337);

    host.innerHTML = "";
    var frag = document.createDocumentFragment();

    /* Jittered-grid layout for the uniform end. Cells are laid out to match
       the pane's aspect ratio rather than as a square, or the grid shows
       through as rows on a wide pane. */
    var cols = 0, rows = 0, order = null;
    if (k.grid) {
      var ar = (host.clientWidth || 700) / (host.clientHeight || 900);
      cols = Math.max(1, Math.round(Math.sqrt(n * ar)));
      rows = Math.ceil(n / cols);
      /* Shuffle which cells get used, so a count that doesn't fill the grid
         exactly leaves gaps scattered rather than a bald patch at the end. */
      order = [];
      for (var q = 0; q < cols * rows; q++) order.push(q);
      for (var q2 = order.length - 1; q2 > 0; q2--) {
        var j2 = Math.floor(r() * (q2 + 1));
        var tmp = order[q2]; order[q2] = order[j2]; order[j2] = tmp;
      }
    }

    for (var i = 0; i < n; i++) {
      /* Size distribution skewed small — the references are mostly pinpricks. */
      var dBase = D_LO + (D_HI - D_LO) * Math.pow(r(), 2.6);

      /* Colour and brightness come from the UNSCALED diameter, so the size
         slider is a pure visual scale and does not quietly restyle the field.
         Finding 2: saturation rises monotonically with size in the references
         (0.13 -> 0.40 across size quartiles); r2-03 had it inverted at the top,
         its largest stars being its least colourful. */
      var hue = HUES[Math.floor(r() * HUES.length)];
      var sat = Math.min(0.55, ramp(dBase, 0.10, 0.42, 0.85) * (0.75 + r() * 0.5));
      var peak = Math.min(1.0, ramp(dBase, 0.16, 1.0, 0.7) * (0.85 + r() * 0.25));

      var x, y;
      if (k.grid) {
        var cell = order[i];
        x = ((cell % cols) + r()) / cols * 102 - 1;
        y = (Math.floor(cell / cols) + r()) / rows * 102 - 1;
      } else {
        do {
          x = -1 + r() * 102;
          y = -1 + r() * 102;
        } while (r() >= densityAt(x / 100, y / 100, k) / dmax);
      }

      var s = starStyle(dBase, dBase * sizeMul, hue, sat, peak, dBase > 4.2);
      var el = document.createElement("i");
      el.setAttribute("style",
        "left:" + x.toFixed(2) + "%;top:" + y.toFixed(2) + "%;" +
        "width:" + s.box.toFixed(1) + "px;height:" + s.box.toFixed(1) + "px;" +
        "background:" + s.bg);
      frag.appendChild(el);
    }
    host.appendChild(frag);
    return { count: n, sizeMul: sizeMul, cluster: k };
  }

  window.__starLab = {
    build: build,
    COUNT: COUNT, SIZE: SIZE, CLUSTER: CLUSTER,
    LABELS: LABELS, CLUSTER_LABELS: CLUSTER_LABELS
  };
})();
