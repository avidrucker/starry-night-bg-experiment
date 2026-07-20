#!/usr/bin/env python3
"""Generates the round-3 study assets.

    python3 r3-studies/gen_r3.py

Writes:
    cloud-a2.css   pure-CSS three-scale radial-gradient cloud
    star-b1.js     size <-> saturation coupling
    star-b2.js     B1 plus bloom
    star-b3.js     two populations only

WHY THE STARS ARE JAVASCRIPT AND NOT CSS. The mixer needs to swap star fields
independently of clouds, and a swap has to actually re-run. A stylesheet full
of box-shadows can't do per-star bloom, and a fetched HTML fragment breaks when
the gallery is opened over file://. A script that registers a builder function
works in both, re-runs on demand, and keeps each variant self-contained.

EVERYTHING HERE IS STATIC. No animation, no blink, per the round-3 brief.
"""
import math
import pathlib
import random

OUT = pathlib.Path(__file__).resolve().parent

# ── Density ────────────────────────────────────────────────────────────────
# 600 stars/megapixel was chosen deliberately BELOW both references (879 and
# 1888) because r2-03 measured 927 and read as too dense. Star positions are
# percentages, so the count is fixed and the effective per-megapixel density
# moves with the pane. 700x900 (0.63 MP) is the measurement size used all
# project, so N is calibrated there: 0.63 * 600 = 378.
N_STARS = 420


# ── Gentle large-scale density drift ───────────────────────────────────────
# r2-03 drew 86% of its stars from 5 gaussians at sigma 0.105 of the tile and
# the user called it "too clumpy" — those clusters are individually
# identifiable as blobs. This replaces them with 3 very broad overlapping
# swells (sigma ~0.4) over a high baseline, so density varies without any
# cluster ever becoming a countable object.
DRIFT = [
    (0.30, 0.62, 0.42, 0.55),   # cx, cy, sigma, amplitude
    (0.74, 0.34, 0.38, 0.45),
    (0.52, 0.86, 0.45, 0.38),
]
BASELINE = 0.52


def density(x, y):
    d = BASELINE
    for cx, cy, sg, amp in DRIFT:
        d += amp * math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * sg * sg))
    return d


_DMAX = max(density(i / 40, j / 40) for i in range(41) for j in range(41))


def place(rng):
    """Rejection-sample one position under the drift field."""
    while True:
        x, y = rng.uniform(-1, 101), rng.uniform(-1, 101)
        if rng.random() < density(x / 100, y / 100) / _DMAX:
            return round(x, 2), round(y, 2)


# ── Colour ─────────────────────────────────────────────────────────────────
# Hues sampled off the references. Weighted, but saturation is what decides
# whether a hue is actually visible — see below.
HUES = ([158] * 9 +      # green
        [186] * 7 +      # cyan
        [212] * 6 +      # blue
        [ 88] * 5 +      # yellow-green
        [ 44] * 3 +      # warm amber
        [330] * 2 +      # pink
        [268] * 1)       # violet


def sat_for(d, lo, hi, d_lo=1.6, d_hi=11.0):
    """Finding 2: saturation rises monotonically with diameter.

    The references measure 0.13 -> 0.26 -> 0.36 -> 0.40 (A) and 0.10 -> 0.13 ->
    0.22 -> 0.31 (B) across size quartiles. r2-03 measured 0.18 -> 0.34 -> 0.27
    -> 0.19: scrambled, and INVERTED at the top, so its biggest and most
    visually dominant stars were its least colourful. That is the single
    biggest perceptual miss round 2's metrics could not see.
    """
    t = max(0.0, min(1.0, (d - d_lo) / (d_hi - d_lo)))
    return lo + (hi - lo) * (t ** 0.85)


def bright_for(d, lo, hi, d_lo=1.6, d_hi=11.0):
    """Peak brightness also scales with size: 35 -> 129 (A), 33 -> 104 (B)."""
    t = max(0.0, min(1.0, (d - d_lo) / (d_hi - d_lo)))
    return lo + (hi - lo) * (t ** 0.7)


def hsl_rgb(h, s, l):
    c = (1 - abs(2 * l - 1)) * s
    x = c * (1 - abs((h / 60) % 2 - 1))
    m = l - c / 2
    r, g, b = [(c, x, 0), (x, c, 0), (0, c, x),
               (0, x, c), (x, 0, c), (c, 0, x)][int(h // 60) % 6]
    return tuple(round((v + m) * 255) for v in (r, g, b))


def star_css(d, hue, sat, peak, bloom=False):
    """One star's inline style: a tight bright core inside a long faint halo.

    THE FALLOFF SHAPE IS THE WHOLE THING. A first pass used three stops with a
    roughly linear ramp and every star rendered as a little shaded marble — a
    visible sphere with a darker rim — because a mid-luminance colour sitting
    at 40% of the radius reads as an EDGE, not as glow. Real points of light
    are the opposite distribution: almost all the energy inside the first
    quarter of the radius, then a long tail that is faint everywhere.

    So: the element box is 4x the nominal diameter, the core occupies only the
    inner ~22% of it, and the remaining 78% is halo below 0.15 alpha. Perceived
    diameter then lands back at roughly d.

    The core is desaturated toward white on purpose. In the footage even deeply
    coloured stars have a white centre — the colour lives in the falloff. A
    star that is uniformly its own hue reads as a coloured dot, not a light.
    """
    # THE CORE KEEPS ITS COLOUR. A first pass pushed the core to near-white
    # (saturation x0.22, lightness up to 0.99) on the theory that real stars
    # have white centres. Measuring it killed that theory: peak-pixel
    # saturation came out 0.01 in every size quartile, against the references'
    # 0.13 -> 0.40. Over black, alpha scales all three channels equally, so the
    # peak pixel's saturation is just the core colour's — a white core can only
    # ever measure white however saturated the halo is.
    #
    # x1.4 rather than x1.0 because at lightness 0.72 the HSL->RGB round trip
    # compresses (max-min)/max; 1.4 is what lands Q4 on the reference's 0.40.
    core = hsl_rgb(hue, min(0.95, sat * 1.4), 0.72)
    skirt = hsl_rgb(hue, min(1.0, sat * 1.6), 0.66)
    # Peak brightness. The first pass ran 131-223 against the references' 35
    # (smallest quartile) to 129 (largest) — roughly double, across the board.
    a0 = min(1.0, 0.19 + 0.49 * peak)
    c = f"{core[0]} {core[1]} {core[2]}"
    k = f"{skirt[0]} {skirt[1]} {skirt[2]}"

    # Stop radii in units of the nominal diameter d, with their alpha as a
    # fraction of a0. Expressing them this way rather than as percentages is
    # what lets bloom simply extend the list — the core keeps its absolute
    # size while the box grows around it.
    stops = [(0.00, c, 1.00), (0.18, c, 0.90), (0.40, k, 0.42),
             (0.68, k, 0.14), (1.16, k, 0.04)]
    if bloom:
        # Finding: reference A peaks at luminance 120 against r2-03's 89 —
        # the references have bright localised cores because big stars LIFT
        # THE BACKDROP around them.
        #
        # The obvious tool, box-shadow, is wrong here: a shadow is painted
        # OUTSIDE the border box, which for these elements starts at 2d, well
        # past where the star has already faded to nothing. The result was a
        # detached ring floating around every large star. Extending the
        # gradient instead keeps the halo continuous with the star.
        stops[-1] = (1.16, k, 0.075)
        stops += [(2.00, k, 0.030), (3.50, k, 0.0)]
    else:
        stops += [(2.00, k, 0.0)]

    box_r = stops[-1][0]
    ramp = ",".join(
        f"rgb({col}/{round(a0 * m, 3)}) {100 * r / box_r:.1f}%"
        for r, col, m in stops)
    box = d * box_r * 2
    return ";".join([
        f"left:{{X}}%", f"top:{{Y}}%",
        f"width:{box:.1f}px", f"height:{box:.1f}px",
        f"background:radial-gradient(circle,{ramp})",
    ])


def emit_stars(name, stars, note):
    """stars: list of (x, y, style-string)."""
    rows = ",\n".join(
        '  "%s"' % s.replace('"', '\\"') for s in stars)
    body = f"""/* GENERATED by gen_r3.py — do not edit by hand.
{note}
   {len(stars)} stars, static. Positions are percentages; sizes are pixels. */
(function () {{
  var S = [
{rows}
  ];
  window.__stars = window.__stars || {{}};
  window.__stars["{name}"] = function (host) {{
    host.innerHTML = "";
    var f = document.createDocumentFragment();
    for (var i = 0; i < S.length; i++) {{
      var el = document.createElement("i");
      el.setAttribute("style", S[i]);
      f.appendChild(el);
    }}
    host.appendChild(f);
  }};
}})();
"""
    (OUT / f"star-{name}.js").write_text(body)
    print(f"wrote star-{name}.js ({len(stars)} stars)")


def sized(rng, n, dmin, dmax, power):
    """Diameters skewed small — the references are mostly pinpricks."""
    return [dmin + (dmax - dmin) * (rng.random() ** power) for _ in range(n)]


# ── B1 · size <-> saturation coupling ──────────────────────────────────────
rng = random.Random(31337)
b1 = []
for d in sized(rng, N_STARS, 1.6, 11.0, 2.6):
    x, y = place(rng)
    hue = rng.choice(HUES)
    s = sat_for(d, 0.10, 0.42) * rng.uniform(0.75, 1.25)
    p = bright_for(d, 0.16, 1.0) * rng.uniform(0.85, 1.1)
    b1.append(star_css(round(d, 2), hue, min(s, 0.55), min(p, 1.0))
              .replace("{X}", str(x)).replace("{Y}", str(y)))
emit_stars("b1", b1,
           "   B1 — saturation and peak brightness both rise with diameter,\n"
           "   the direct fix for Finding 2. Continuous size distribution.")

# ── B2 · B1 plus bloom ─────────────────────────────────────────────────────
rng = random.Random(31337)   # same seed: identical field, so the ONLY visible
b2 = []                      # difference from B1 is the bloom itself.
for d in sized(rng, N_STARS, 1.6, 11.0, 2.6):
    x, y = place(rng)
    hue = rng.choice(HUES)
    s = sat_for(d, 0.10, 0.42) * rng.uniform(0.75, 1.25)
    p = bright_for(d, 0.16, 1.0) * rng.uniform(0.85, 1.1)
    b2.append(star_css(round(d, 2), hue, min(s, 0.55), min(p, 1.0),
                       bloom=(d > 4.2))
              .replace("{X}", str(x)).replace("{Y}", str(y)))
emit_stars("b2", b2,
           "   B2 — B1 with an added halo on stars over 4.2px, lifting the\n"
           "   local backdrop. Same seed as B1, so bloom is the only variable.")

# ── B3 · two populations, no middle band ───────────────────────────────────
rng = random.Random(8642)
b3 = []
n_big = round(N_STARS * 0.11)
for d in sized(rng, N_STARS - n_big, 1.4, 2.7, 1.0):     # tiny, near-white
    x, y = place(rng)
    b3.append(star_css(round(d, 2), rng.choice(HUES), rng.uniform(0.03, 0.10),
                       rng.uniform(0.10, 0.34))
              .replace("{X}", str(x)).replace("{Y}", str(y)))
for d in sized(rng, n_big, 6.0, 14.0, 1.4):             # few, large, saturated
    x, y = place(rng)
    b3.append(star_css(round(d, 2), rng.choice(HUES), rng.uniform(0.34, 0.52),
                       rng.uniform(0.72, 1.0), bloom=True)
              .replace("{X}", str(x)).replace("{Y}", str(y)))
rng.shuffle(b3)
emit_stars("b3", b3,
           "   B3 — two populations and nothing between: many tiny near-white\n"
           "   pinpricks plus a few large saturated bokeh.")


# ── A2 · pure-CSS three-scale cloud ────────────────────────────────────────
# The non-SVG alternative. Its job is to find out whether stacked gradients can
# reach the fine-scale structure turbulence gets for free — Finding 1 wants
# block-sd climbing to ~15.5 at 8px. Sizes are in PIXELS so the small tier
# stays small on a big pane; positions are percentages so composition holds.
rng = random.Random(2024)
# Two sets. The large and mid tiers stay near the ramp so the composition
# reads as one sky; the small tier needs genuinely lighter AND darker extremes,
# because a 40px gradient in a colour six points from its surroundings is
# invisible no matter how many of them you stack.
TINTS = ["#1a5745", "#14503f", "#0d3a4a", "#22684f", "#0a3a30", "#2a7a5e",
         "#0f4438", "#123f4a"]
TINTS_FINE = ["#3d9678", "#0a2a26", "#2f8a6d", "#07231f", "#1d6b7e",
              "#35a07f", "#0c322c", "#256b52"]
TIERS = [
    (6,  (520, 1000), (0.22, 0.42)),   # large — the swells
    (16, (190, 360),  (0.18, 0.38)),   # mid   — weather
    (130, (26, 78),   (0.30, 0.62)),   # small — texture, the round-2 gap
]
layers = []
for tier, (count, (smin, smax), (amin, amax)) in enumerate(TIERS):
    palette = TINTS_FINE if tier == 2 else TINTS
    for _ in range(count):
        w = rng.uniform(smin, smax)
        h = w * rng.uniform(0.62, 1.55)
        a = round(rng.uniform(amin, amax), 2)
        hexa = format(round(a * 255), "02x")
        layers.append(
            f"    radial-gradient({w:.0f}px {h:.0f}px at "
            f"{rng.uniform(-6, 106):.1f}% {rng.uniform(-6, 106):.1f}%, "
            f"{rng.choice(palette)}{hexa} 0%, transparent 70%)")

(OUT / "cloud-a2.css").write_text(
    "/* GENERATED by gen_r3.py — do not edit by hand.\n"
    "   A2 — pure CSS, no SVG. Three scales of radial gradient stacked:\n"
    f"   {TIERS[0][0]} large swells, {TIERS[1][0]} mid, {TIERS[2][0]} small.\n"
    "\n"
    "   The small tier is the experiment. Round 2's backdrop had only the\n"
    "   large tier, which is why its block-sd stayed flat from 128px down to\n"
    "   8px while the references climb. Gradient stops are smooth by nature,\n"
    "   so this may still lose to turbulence at the finest scale — that is\n"
    "   exactly what the comparison is for.\n"
    "\n"
    "   Sizes in px, positions in %: fine structure keeps its absolute scale\n"
    "   while the composition scales with the pane. */\n"
    "\n"
    ".cloud {\n"
    "  background-image:\n"
    + ",\n".join(layers) + ";\n"
    # 1.5px, not 3px. A first pass blurred by 3px and erased the entire small
    # tier — the thing the tier exists to provide. Just enough to soften the
    # banding on the large gradients.
    "  filter: blur(1.5px);\n"
    "}\n")
print(f"wrote cloud-a2.css ({sum(t[0] for t in TIERS)} gradients)")
