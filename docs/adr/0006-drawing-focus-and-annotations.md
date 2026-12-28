# ADR 0006 — Drawing step focus and scene-anchored annotations

- **Status:** Accepted and implemented in `@molecular-motion/svg` and `@molecular-motion/three`.
- **Scope:** Shared scene geometry (`packages/svg/src/scene.ts`), SVG rendering, export, and DOM runtime (`packages/svg`), and 3D framing and labels (`packages/three`).
- **Context:** [RFC 0010](../rfcs/0010-step-focus-and-annotations.md) (semantic `focus` and `annotations`), [ADR 0001](0001-nucleic-geometry-animation.md) (geometry animation), [ADR 0002](0002-drawing-excision.md) (excised coordinate map).

## 1. Problem

RFC 0010 adds semantic `focus` and `annotations` fields to `MechanismStep`. Both the 2D SVG renderer (static `renderSvg`, standalone `exportSvg`, and live `@molecular-motion/svg/dom` player) and the 3D Three.js stage (`@molecular-motion/three`) must translate those biological references into clean framing and non-overlapping scene callouts without regressing any existing render baseline.

Specifically:

1. **Shared semantic resolution:** Resolving an actor, copy instance, protein site, nucleic site, or nucleic interbase span into canvas coordinates (respecting excised coordinate maps from ADR 0002 and surface site anchors) should happen once in `buildSvgScene` so 2D and 3D agree on what is framed and where each annotation points.
2. **Zero regression on existing scenes:** Every document that omits `focus` and `annotations` must produce the exact same `SvgScene` fields, SVG markup, and `exportSvg` output byte-for-byte.
3. **Non-overlapping callouts in 2D and 3D:** Annotations must never cover proteins, DNA/RNA helices, actor pills, chain callouts, compartment labels, or each other.
4. **Smooth camera transitions:** Changing `focus` between steps (or entering/leaving a focused step) must animate smoothly in both 2D DOM (`viewBox` interpolation) and 3D (`ThreeStage` camera interpolation), while strictly respecting `prefers-reduced-motion`.

## 2. Decisions

### D1. Scene representation (`SvgScene.focusBox` and `SvgScene.annotations`)

`buildSvgScene` resolves two optional properties on `SvgScene`:

- `annotations?: SceneAnnotation[]` — omitted when `step.annotations` is absent or yields no visible targets. Each entry carries `key`, optional `id`, `target`, `text`, `emphasis` (`'note' | 'alert'`), canvas `anchor`, box centre `(x, y)` and size `(width, height)`, and leader geometry (`leaderStart`, `leaderMid`).
- `focusBox?: SceneFocusBox` (`{ x, y, width, height }`) — omitted when `step.focus` is absent or names no visible entities.

Omitting both properties whenever absent guarantees that every pre-existing v2–v8 document produces byte-identical `renderSvg` output.

### D2. Anchor resolution and 2D anti-overlap placement

Each annotation target resolves deterministically in canvas space:

- **Nucleic site (`acid.site`)**: the site's resolved `(x, y)` on its molecule (via `coordinateMapOf` when intervals have been excised).
- **Actor site (`actor.site`)**: the actor's deterministic surface anchor (`siteAnchor`) offset from the actor's centre.
- **Nucleic acid (`acid`)**: the molecule's primary site or canvas midpoint on its helix row.
- **Actor instance (`actor` / `actor#n`)**: the actor's placed centre, with the leader tip pulled back to its outer radius so the pointer meets the silhouette rather than burying inside the body.

Candidate box centres are sampled radially around the anchor across multiple rings and 8 compass directions. Each candidate is scored with the existing `CALLOUT_COST` hierarchy (canvas bounds → lying over bodies, pills, chains, helices, membranes, area names, or earlier annotations → leader crossings → ghosts, with distance as a tie-breaker). Long annotation texts wrap deterministically (`annotationLines`) so boxes stay compact.

### D3. Deterministic `focusBox` framing

When `step.focus` is present:

1. Collect the bounding boxes of every visible actor in `focus.actors` (body, chains/markers, and callout pill) and of `focus.target`:
   - `acid` + `span`: the mapped interbase interval `[from, to]` on `acid`'s row (honouring `coordinateMapOf` for excised intervals).
   - `acid.site`: the site's span or local neighbourhood, including room for any lesion callout.
   - `actor` or `actor.site`: the actor's body, chains, and callout pill (plus the site neighbourhood).
2. Also include the placed boxes of any `SceneAnnotation` targeting an entity inside the focus set so annotations on focused subjects are never clipped.
3. Expand by a safe margin (`48 px` horizontal, `40 px` vertical), enforce a minimum focus width (`320 px`, preventing excessive zoom on single points), expand to match the canvas aspect ratio (`scene.width / scene.height`), cap at the full canvas dimensions, and clamp inside `[0, scene.width] × [0, scene.height]`.

### D4. SVG rendering, export, accessibility, and DOM `viewBox` interpolation

- **`renderSvg`**:
  - Uses `scene.focusBox` as the `<svg viewBox="...">` in non-compact mode (falling back to `0 0 width height` when absent).
  - Emits `<g class="mm-layer" data-layer="annotations">` only when `scene.annotations` is non-empty, styling `'note'` (neutral surface card with accent/muted stroke) and `'alert'` (alert-tinted card and leader) using theme CSS tokens (`--mm-surface`, `--mm-ink`, `--mm-accent`, `--mm-alert`) for both light and dark themes.
  - Appends an `Annotations: ...` summary sentence to `describeScene(scene)` when annotations are present so screen readers announce them.
- **`exportSvg`**:
  - When `scene.focusBox` is absent, `calloutBox` also accounts for `scene.annotations` so no annotation is clipped at the file border.
  - When `scene.focusBox` is present, `calloutBox` preserves the focused crop (growing only for annotations anchored inside the focus frame rather than pulling in off-focus actors).
- **`@molecular-motion/svg/dom`**:
  - `patchSvg` keeps the existing `<svg>` element across `viewBox` changes so persistent actor and annotation DOM nodes preserve CSS transitions, and accepts `preserveViewBox: true` while a camera animation is driving the `viewBox`.
  - `animateViewBox` interpolates `[x, y, width, height]` with the stylesheet's `motionTiming` curve via `requestAnimationFrame`; interrupting mid-flight starts the next transition seamlessly from the currently visible `viewBox`.
  - `createFigure` runs `animateViewBox` alongside `animateGeometry` whenever the `viewBox` changes on the same canvas size, and skips animation immediately when `prefersReducedMotion()` or `timing.duration === 0`.

### D5. 3D framing and projected annotations (`@molecular-motion/three`)

- **`frameScene(scene)`**: when `scene.focusBox` is present, returns `{ x0: x, y0: y, x1: x + width, y1: y + height }` directly. `ThreeStage` already interpolates `viewFrom → viewTo` smoothly over `VIEW_MS` (and snaps immediately under `prefers-reduced-motion`), so 3D camera transitions follow `step.focus` automatically.
- **`LabelLayer` & `styles.ts`**: projects each `scene.annotations` item into 3D (binding actor-targeted annotations to the actor's live `Whereabouts` discs with matching `owner`, and nucleic/site targets to their 3D anchor point) and runs them through the existing 3D `place()` callout solver alongside actor pills, chain callouts, and lesion alerts, styled distinctly for `note` and `alert` in both light and dark themes.

## 3. Consequences

- 2D SVG, exported SVGs, and 3D Three.js share one semantic focus rectangle and one set of scene-anchored annotations.
- Every v2–v7 and baseline v8 document without `focus` or `annotations` remains 100% byte-identical.
- Interruptible, reduced-motion-aware camera transitions work uniformly across 2D DOM and 3D WebGL stages.
