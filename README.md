# starry-night-bg-experiment

CSS-only recreations of a starfield-over-nebula background, built to be
cross-compared. Reference material: two screen recordings in
`~/Videos/simplescreenrecorder-2026-07-19_*.webm` — dark teal-green nebula with
a cool blue patch upper-right, and clumpy multicoloured particles.

Two rounds live here side by side:

| | gallery | backdrop | what it is |
|---|---|---|---|
| **Round 2** | `index2.html` | `shared/nebula2.css` | six techniques, graded against measurements of the source. **Start here.** |
| Round 1 | `index.html` | `shared/nebula.css` | the original five, left untouched for before/after |

**Nothing moves except the stars blinking.** Stars never translate, and as of
round 2 the nebula behind them doesn't drift either — `nebula2.css` is
completely static. (Round 1's `nebula.css` still has a slow drift on it.)

Open a gallery and **drag the bottom-right corner of any pane** to resize it.
That's the actual test — the brief was "any arbitrary size".

```
starry-night-bg-experiment/
├── index2.html             ← ROUND 2 gallery (start here)
├── index.html              ← round 1 gallery, unchanged
├── ref/                    ← reference frames, shown in index2.html
├── shared/
│   ├── nebula2.css         ← round-2 backdrop, regraded and static
│   ├── nebula.css          ← round-1 backdrop, still drifts
│   ├── demo.css            ← page chrome for the standalone demos
│   ├── gen_shadows2.py     ├─ round-2 generators
│   ├── gen_particles2.py   │
│   ├── gen_property_field.py ┘
│   ├── gen_shadows.py      ├─ round-1 generators
│   └── gen_particles.py    ┘
├── r2-01-box-shadow/       ├─ ROUND 2
├── r2-02-tiled-gradients/  │
├── r2-03-dom-particles/    │
├── r2-04-svg-noise/        │
├── r2-05-property-field/   │  ← new: 1 element, 96 independent blinks
├── r2-06-blend-fields/     ┘  ← new: screen-blended layers
├── 01-box-shadow/          ├─ round 1
├── 02-tiled-gradients/     │
├── 03-dom-particles/       │
├── 04-svg-noise/           │
└── 05-perspective-3d/      ┘  (retired in round 2)
```

No build step is required to *view* anything — the Python scripts only
regenerate the static assets they produced. Nothing uses JavaScript at runtime.
Open the files directly, or serve the folder (`python3 -m http.server`) — the
`file://` protocol works too.

---

# Round 1 — the original five

| # | Technique | Star count | Density on resize | Per-star blink | Weight |
|---|-----------|-----------|-------------------|------------------|--------|
| 01 | `box-shadow` list | 2450 | constant (px tile) | ✗ layer-wide only | 88 KB CSS |
| 02 | tiled `radial-gradient`s | ~unbounded | constant (px tile) | ✗ layer-wide only | 4 elements, ~5 KB |
| 03 | DOM particles + custom props | 520 | **thins out** | ✓ fully independent | 520 elements |
| 04 | SVG `feTurbulence` | ~unbounded | constant (px tile) | ✗ cross-fade fake | 3 SVGs, ~2 KB |
| 05 | `perspective` + `nth-child` | 180 | **thins out** | ✓ independent | 180 elements, ~5 KB CSS |

### 01 · box-shadow starfield
The classic. One 1px element per depth layer; every star is one entry in that
element's `box-shadow`. **Its wall:** individual shadows can't be animated, so
stars can only blink as a whole layer — with no drift to distract the eye, the
four layers pulsing at mutually prime rates is the entire effect. Shadows are
also absolute px offsets that can't repeat, so covering a large container needs
manual duplicate copies (`::after` plus a `<b>` child reach 4000x2000).

### 02 · tiled radial-gradients
Zero star elements. Each layer is one div whose `background-image` is a list of
`radial-gradient()`s, each on its own rectangular, pairwise-coprime tile grid.
Truly resolution-independent and by far the smallest. **Its wall:** even
density and a faint lattice — mitigated with a large soft `mask-image` that
reintroduces clumping — plus layer-wide blinking only, same ceiling as 01.

### 03 · DOM particles + custom properties
520 `<i>`s, each carrying its identity as inline custom properties, read by a
single CSS rule. Every star blinks on its own clock with its own phase, which
no other version here can do at this granularity — visually the closest to the
reference. **Its wall:** 520 composited layers, and a fixed count means density
thins as the container grows.

### 04 · SVG feTurbulence noise
The stars aren't authored, they're derived: fractal noise thresholded so only
its rare peaks survive as specks. Change one `baseFrequency` and the whole sky's
density changes. **Its wall:** nothing inside an SVG filter is animatable from
CSS, so the blink is faked — a second copy of the field, offset half a tile and
pulsing in exact anti-phase, so one set of stars fades out as another fades in
and total brightness stays flat.

### 05 · perspective depth field
Real 3D held still. Each star sits at a fixed `translateZ`, and the browser
derives its rendered size and its offset from the perspective origin from that
one number — a single 10px base size becomes 2px far pinpricks and 8px near
discs, with the CSS never stating a second size. All 180 elements are
byte-identical; every difference comes from `:nth-child()` buckets on coprime
moduli (17 × 13 × 5 × 4 × 9, plus 11 × 3 jitter). The "no build step" answer to
03. **Its wall:** static depth means far stars collapse toward the perspective
origin, so the field clusters centrally and leaves the corners thin.

## Notes that cost time to find — round 1

- **`box-shadow` blur destroys a starfield.** It spreads a dot's colour over
  many pixels and craters its peak alpha, so everything reads as haze. Keep the
  sharp layers at blur 0 and put softness in dedicated glow/bokeh layers.
- **`feFuncA type="gamma"` with a big exponent yields an empty sky.**
  `fractalNoise` is centred on 0.5 and rarely exceeds ~0.85, so `0.85^70 ≈ 0`.
  Use a steep `type="linear"` ramp (slope 60, intercept -45.6) as a hard
  threshold instead.
- **An animated property always beats a static declaration.** In 05 the near
  bokeh can't be dimmed with `opacity: .5`, because the blink animation also
  writes `opacity` and wins outright — it needs its own keyframes. Same rule
  bites with `transform`: two animations on one element don't compose, the last
  declared wins, which is why 05's depth transform is static and its animation
  touches opacity only.
- **A stationary field exposes the lattice that motion was hiding.** 05 read as
  a clean grid at 11 x 7 slots once the travel was removed; it needed 17 x 13
  plus jitter offsets on coprime moduli to read as scatter again.
- **Square tiles of the same size all repeat on one lattice** and the eye finds
  the grid instantly. Rectangular coprime tiles (137×181, not 137×137) fix it.
- **`radial-gradient(closest-side …)` sizes the dot relative to its tile**, so a
  "1px star" becomes a huge smudge as the tile grows. Use explicit px radii.

`prefers-reduced-motion: reduce` disables all animation in every version
(handled once per round, in `shared/nebula.css` and `shared/nebula2.css`).

## Regenerating round 1

```sh
python3 shared/gen_shadows.py > 01-box-shadow/shadows.css   # density, palette, tile size
python3 shared/gen_particles.py                             # rewrites 03-dom-particles/index.html
```

Both are seeded, so output is reproducible.

---

# Round 2 — measured parity

Round 1 was built by eye. Round 2 was built against numbers: each demo is
screenshotted 5s in at 700x900, the backdrop is estimated by local mean and
subtracted, and the residual is thresholded and flood-filled into star blobs.
Everything below is measured that way, on both the demos and matched frames
from the source videos.

## Where round 2 landed

| | stars/MP | median ø | ø ratio | peak | clumping | empty cells |
|---|---|---|---|---|---|---|
| **reference A** | 879 | 4.7px | 3.8 | 74 | 2.82 | 19/130 |
| **reference B** | 1888 | 3.2px | 3.8 | 58 | 6.56 | 11/130 |
| r2-01 box-shadow | 874 | 3.4px | 2.3 | 69 | **3.45** | 19 |
| r2-02 tiled gradients | 871 | 3.0px | 4.4 | 67 | 1.52 | 11 |
| r2-03 DOM particles | 927 | 3.4px | 2.5 | 81 | **3.95** | 24 |
| r2-04 SVG noise ×3 | 866 | 2.3px | 3.3 | 49 | 2.01 | 9 |
| r2-05 @property field | 976 | 3.2px | 4.6 | 42 | 2.52 | 7 |
| r2-06 blend fields | 867 | 3.4px | 5.3 | 68 | 1.59 | 9 |

Backdrop, all six: luminance median 43–47 (reference 44–49), saturation
0.81–0.83 (reference 0.85–0.86), hue ~171° (reference 169–171°). Round 1 sat at
luminance 28–34 and saturation 0.97.

Star colour, all six: 48–70% white (reference 39–57%). Round 1 was 14–29% white
and 39–49% green — the single most visible error of that round.

## The one gap that didn't close

**Tiled techniques cannot cluster.** r2-01 and r2-03 place every star from a
seeded generator, so they can genuinely concentrate stars into regions, and they
reach 3.45 and 3.95 variance/mean against the references' 2.82 and 6.56.
Everything else takes its positions from a lattice, and a lattice is uniform by
construction. The only lever left is modulating brightness by region with a
mask, which tops out around 1.5–2.5 before it starts deleting the field instead
of clumping it.

That mask is knife-edged and worth knowing about: at a 0x1a floor it cut 02 from
886 to 437 stars/MP and opened 52 empty cells; at 0x4d it did nothing at all
(0.75 variance/mean, 2 empty cells). The usable window is roughly 0x24–0x2e, and
the blob size matters more than the floor — enlarging blobs by a third made them
overlap into a flat mask no floor value could rescue.

## The six

| # | Technique | Stars | Density on resize | Per-star blink | Weight |
|---|-----------|-------|-------------------|----------------|--------|
| r2-01 | `box-shadow` list | 1772 | constant (px tile) | ✗ layer-wide | 80 KB CSS |
| r2-02 | tiled `radial-gradient`s | ~unbounded | constant | ✗ layer-wide | 4 elements |
| r2-03 | DOM particles | 680 | **thins out** | ✓ independent | 680 elements |
| r2-04 | SVG `feTurbulence` ×3 | ~unbounded | constant | ✗ layer-wide | 3 SVGs |
| r2-05 | `@property` field | ~unbounded | constant | ✓ **independent, 1 element** | ~40 KB CSS |
| r2-06 | screen-blended layers | ~unbounded | constant | ✗ layer-wide | 6 elements |

### r2-05 · @property field — the new one
The interesting result of this round. `@property` with `syntax: '<number>'`
makes a custom property interpolable, and multiple animations on one element
compose freely **as long as each writes a different property**. So one div
carries 96 radial-gradient stars whose alphas are `--a1`…`--a96`, with 96
animations each on its own duration and phase.

That breaks the trade the other five are stuck with: independent per-star
blinking with zero star elements. Density isn't a problem either, because each
gradient tiles — one `--aN` drives every copy of that star across the field, so
96 gradients give 96 blink groups *and* ~880 stars/MP at any size.

Its cost is unmeasured and probably real: the browser recomputes a 96-gradient
`background-image` on every frame in which any `--aN` changes, and one always
is. That belongs to the performance round.

### r2-06 · screen-blended layers — the other new one
Six tiled fields composited with `mix-blend-mode: screen`. Overlapping dots add
toward white instead of occluding, so a spot where three layers coincide reads
brighter and larger than any layer draws. Size and brightness variety emerge
from coincidence rather than being authored — which is the appeal, and also why
its diameter ratio (5.3) is the least controllable of the six.

## Notes that cost time to find — round 2

- **`baseFrequency` sets turbulence density; the threshold sets size.** Round 1
  turned the threshold to fix a 20x density error and got uniform sand. Worse,
  the two are coupled — lowering `baseFrequency` makes features fewer *and*
  bigger — so one pass can't give a size spread at a chosen density. Hence three
  passes. The threshold is also violently sensitive: intercept -35.4 → -36.4 cut
  one band from 605 to 257 stars/MP.
- **`mix-blend-mode: multiply` inside `isolation: isolate` paints, it doesn't
  darken.** An isolated group's initial backdrop is transparent, and where
  backdrop alpha is zero the multiply formula collapses to "use the source". A
  grey damp layer over a transparent star field rendered the whole sky flat grey
  (luminance 181, zero detectable stars). A mask has no backdrop dependency —
  it multiplies alpha directly.
- **Headless Chrome screenshots don't advance compositor animations.** Under
  `--virtual-time-budget`, five of the six demos appeared frozen — 0.0% of pixels
  changed between t=2.0s and t=3.4s — while r2-05 animated. That's because
  r2-05 animates custom properties on the main thread and the rest animate
  `opacity` on the compositor. All six animate correctly in a real browser;
  verify with `getComputedStyle` over time, not with screenshot diffs.
- **Star alpha needs tuning separately from count and size.** r2-01 hit its
  density and diameter targets while measuring peak brightness 107 against the
  reference's 58–74. Right number of stars, right size, still wrong.

## Regenerating round 2

```sh
python3 shared/gen_shadows2.py > r2-01-box-shadow/shadows.css   # density, palette, clustering
python3 shared/gen_particles2.py                                # rewrites r2-03's index.html
python3 shared/gen_property_field.py                            # rewrites r2-05's stars.css
```

All three are seeded, so output is reproducible. r2-02, r2-04 and r2-06 are
hand-authored — no build step.
