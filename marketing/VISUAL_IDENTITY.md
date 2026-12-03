# Visual identity

This keeps the existing identity and writes down its rules. The Site's tokens in `apps/site/app/app.css` are authoritative for the Site. Phase 2 adds the article layout and figure components, and phase 3 adds the missing logo files.

## Character

Quiet, typographic, built on a visible grid. White space and alignment do most of the work, and one orange does the pointing. The existing `og.png` is the reference: a light ground, faint grid lines, a large ink headline and one orange line.

Avoid glowing orbs, neural networks, particles, circuitry, robots, purple gradients, glass effects, stacks of rounded cards, and dashboards that show nothing real.

## Logo

| File in `apps/site/public/` | Use |
| --- | --- |
| `logo.svg` | Light backgrounds |
| `logo-dark.svg` | Dark backgrounds |
| `favicon.svg`, `favicon.ico`, `apple-touch-icon.png` | Browser and device icons |

- The mark is a hexagonal "G" in ink with an orange inner shape. The wordmark is lowercase.
- Clear space: at least half the mark's height on every side.
- Minimum size: 96 px wide for the full logo. Below that, use the mark alone, down to 16 px.
- Don't recolour, stretch, outline, rotate, add effects, or place it on a busy image.
- Still to make in phase 3: monochrome black and white, a standalone mark, and a social avatar. They derive from the current drawing. There is no redesign.

## Colour

| Role | Value |
| --- | --- |
| Ink | `#20252C` |
| Orange | `#F25619` |
| Light ground / text / muted text | `oklch(1 0 0)` / `oklch(0.145 0 0)` / `oklch(0.556 0 0)` |
| Dark ground / text / muted text | `oklch(0.145 0 0)` / `oklch(0.985 0 0)` / `oklch(0.708 0 0)` |
| Error | `oklch(0.577 0.245 27.325)` light, `oklch(0.704 0.191 22.216)` dark |

Measured contrast (WCAG needs 4.5:1 for body text, and 3:1 for large text and meaningful shapes):

| Pair | Ratio | So |
| --- | --- | --- |
| Ink on white | 15.41 | Any text |
| Orange on white | 3.43 | Large headlines and shapes only. **Never body text or small labels.** |
| White on orange | 3.43 | Large text only |
| Orange on ink | 4.49 | Large text and shapes |
| Orange on the dark ground | 5.77 | Any text |

Use orange for one thing per image. The product UI stays neutral so it fits inside the Host's design. Charts use ink, greys and one orange series, with direct labels.

## Type

- **Inter** for everything, loaded as the Site loads it today. Headlines are semibold with tight tracking.
- **The system mono stack** for code, typed requests and figure labels that need to align. Use `tabular-nums` for numbers.
- Essays use the same typeface with their own scale. The targets for phase 2's design pass are body text at 18 px with a line height near 1.7 and a 65 to 70 character measure. Captions are never smaller than 14 px.

## Diagrams

Orange marks where uncertainty lives. A reader who learns the system in one figure can read the next. Every element also has a shape cue, so the meaning survives without colour.

| Element | Colour | Shape cue |
| --- | --- | --- |
| A person's or agent's intent | Plain ink outline, no fill | Rounded ends, set in quotation marks when it is a request |
| Probabilistic interpretation (a model) | Orange | Dashed border |
| A typed decision | Ink text on the ground | Mono label in a square-cornered box |
| Validation or policy boundary | Ink | Double rule that arrows must cross |
| Deterministic execution (code) | Solid ink, light text | Solid square-cornered box |
| Application state | Neutral grey | Grid-pattern fill |

- Flow runs left to right, and top to bottom on narrow screens.
- Draw as hand-written SVG with colours from CSS custom properties, so one file works in light and dark.
- Each figure has a `<title>`, a `<desc>` and a visible caption that states its point.
- Text stays legible at 360 px wide, and again as a 1200 px social image.
- If removing a shape loses no information, remove it.

## Making images

- SVG is the source, in `assets/templates/` and `assets/diagrams/`. Social platforms need PNG, so each one is rendered and the PNG committed.
- `pnpm assets:render` (phase 3) is the render step, so any contributor can run it.
- **Vector Craft** (`vectorcraft-cli`) is an optional drawing tool for icons and artwork. It is installed on the owner's machine and isn't a project dependency. `vectorcraft-cli convert in.svg out.png --scale 2` gives a quick PNG, and converting `logo.svg` worked on 2026-12-03 with version 0.24.1. Commit the SVG, not only the `.vectorcraft` file.
- Sizes: article card 1200×630, square 1080×1080, X header 1500×500, avatar 800×800. Check each platform's current limits before exporting.
- Check the licence of anything sourced from outside, and record it in `operations/source-registry.md`.
