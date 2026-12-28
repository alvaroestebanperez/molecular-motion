# RFC 0010 — Step-level semantic camera focus and scene-anchored annotations

- **Status:** Accepted and implemented in `@molecular-motion/core`, `@molecular-motion/svg`, and `@molecular-motion/three`.
- **Builds on:** [RFC 0002](0002-step-references-and-viewer.md) (step metadata), [RFC 0004](0004-nucleic-acid-geometry.md) (nucleic coordinates), [RFC 0005](0005-assemblies-and-occupancy.md) (copy instances), [RFC 0009](0009-asymmetric-joins-and-flaps.md) (`schemaVersion: 8`).
- **Schema:** `schemaVersion: 8` (purely additive optional fields on `step`, before `v8` is published).
- **Renderer decisions:** [ADR 0006](../adr/0006-drawing-focus-and-annotations.md).

## 1. Problem

Complex biological mechanisms often span multiple compartments, long nucleic-acid duplexes, or several simultaneous complexes. While a step's `title`, `summary`, and `description` narrate what happens in prose beside the figure, two editorial capabilities have been missing from the mechanism language itself:

1. **Directing the reader's gaze to the active region of a step.** When a single catalytic site, DNA nick, or protein complex is the center of a step, authors need a way to frame that region cleanly in both 2D and 3D viewers without authoring renderer-specific viewBoxes, zoom factors, or camera coordinates.
2. **Pinning short explanatory notes or alerts directly to molecular entities in the scene.** Prose below the figure forces the reader's eyes back and forth; a brief note or warning anchored to a specific actor, copy, or site (for example, `"3′-OH attacks phosphate"` or `"Break stalls fork"`) communicates the local mechanism immediately.

Both capabilities must obey the central principle of Molecular Motion: **mechanism definitions name biological entities and coordinates, never pixels, viewBox rectangles, or camera coordinates.** Each renderer translates those semantic declarations into its own visual space (2D SVG `viewBox` and callouts, 3D Three.js camera framing and projected HTML labels).

## 2. Scope

- Two optional fields on `MechanismStep`:
  - `focus?: StepFocus` — names the biological entities (actor instances, nucleic acids, sites, or a nucleic-acid interbase span) that a step should frame.
  - `annotations?: StepAnnotation[]` — ordered list of scene-anchored notes or alerts attached to an actor, copy instance, or `actor.site`.
- Static structural and referential validation in `validateMechanism` and the generated JSON Schema (`packages/core/schema.json`).
- No change to biological simulation state (`MechanismState`), action semantics, or `CURRENT_SCHEMA_VERSION` (remains `8`).

Explicitly **outside** scope:

- Pixel offsets, camera angles, zoom multipliers, or screen-space alignment hints in YAML/JSON.
- Persistent multi-step annotation state or actions that mutate annotations (annotations are declarative per step; renderers may animate continuity across steps when an annotation keeps the same `id`).
- Free-floating canvas annotations with no biological target.

## 3. Schema and types

```ts
export type AnnotationEmphasis = 'note' | 'alert';

export interface StepFocus {
  /** Actor instances (or nucleic acids) to keep in frame. */
  actors?: string[];
  /** Focal actor instance or site (`actor` or `actor.site`). */
  target?: string;
  /** Optional interbase interval `[from, to]` on a nucleic acid named by `target`. */
  span?: [number, number];
}

export interface StepAnnotation {
  /** Optional stable key across steps, unique within a step. */
  id?: string;
  /** Actor instance or site (`actor` or `actor.site`) the annotation points to. */
  target: string;
  /** Human-readable annotation text. */
  text: string;
  /** Visual emphasis: `'note'` (default) or `'alert'`. */
  emphasis?: AnnotationEmphasis;
}
```

Added to `MechanismStep`:

```ts
export interface MechanismStep {
  id: string;
  title: string;
  summary?: string;
  description?: string;
  keyEvents?: string[];
  references?: string[];
  focus?: StepFocus;
  annotations?: StepAnnotation[];
  duration?: number;
  actions: ActionNode[];
}
```

### Authoring example

```yaml
steps:
  - id: nick-sensing
    title: Damage sensor engages the nick
    focus:
      target: dna
      span: [18, 32]
      actors: [sensor]
    annotations:
      - id: nick-alert
        target: dna.break-site
        text: Exposed 3′-OH and 5′-phosphate ends
        emphasis: alert
      - target: sensor
        text: Recruits DNA ligase via BRCT domain
        emphasis: note
    actions:
      - type: recruit
        actor: sensor
        target: dna.break-site
```

## 4. Validation rules

All checks are static (structural and referential) in `validateMechanism`:

### 4.1 `step.focus`

1. Must be a plain object with only keys from `actors`, `target`, `span`.
2. At least one of `actors` or `target` must be provided.
3. `actors`, when present, must be a non-empty array of unique declared instance ids (`actor` for single-copy actors or nucleic acids; `actor#n` for actors declared with `copies`).
4. `target`, when present, must be a declared reference (`actor`, `actor#n`, or `actor.site`).
5. `span`, when present:
   - Requires `target` to name a declared `dna` or `rna` actor (not a `site` and not a protein/molecule/complex).
   - Must be a 2-tuple of integers `[from, to]` with `0 ≤ from < to ≤ nucleicLength(acid)`.

### 4.2 `step.annotations`

1. Must be an array of plain objects, each containing only keys from `id`, `target`, `text`, `emphasis`.
2. `id`, when present, must be a non-empty trimmed string and unique among annotations in the same step.
3. `target` is required and must be a declared reference (`actor`, `actor#n`, or `actor.site`).
4. `text` is required and must be a non-empty trimmed string.
5. `emphasis`, when present, must be `'note'` or `'alert'`.

## 5. Compilation and snapshots

- `focus` and `annotations` are step-level presentation declarations, never simulation state.
- `compileMechanism` preserves `step.focus` and `step.annotations` verbatim on the frozen `snapshot.step` (absent when omitted in the authored document).
- They do not emit `StateChange` entries, do not affect parallel conflict detection, and never fail compilation if a targeted actor is hidden or absent in that step—renderers gracefully skip anchors that are not currently visible.

## 6. Invariants and compatibility

- **S1 (Entity-only semantics).** Neither `focus` nor `annotations` accepts pixel coordinates, viewport dimensions, or camera parameters.
- **S2 (No state side effects).** Adding, editing, or removing `focus` or `annotations` on a step never changes `snapshot.actors`, `snapshot.sites`, `snapshot.interactions`, `snapshot.occupancy`, `snapshot.pairings`, `snapshot.joins`, or `snapshot.timeline`.
- **S3 (Schema v8 compatibility).** `CURRENT_SCHEMA_VERSION` remains `8`. Every v1–v8 document that omits `focus` and `annotations` validates, compiles, and renders identically to before.
