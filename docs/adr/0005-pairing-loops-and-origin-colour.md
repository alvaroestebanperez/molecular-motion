# ADR 0005 — Pairing loops, origin colour, and multi-join routing

- **Status:** Accepted and implemented in `@molecular-motion/svg` and `@molecular-motion/three`.
- **Scope:** Renderers and shared geometry (`packages/svg` and `packages/three`). No schema or core state change beyond [RFC 0009](../rfcs/0009-asymmetric-joins-and-flaps.md).
- **Context:** [ADR 0002](0002-drawing-excision.md) (coordinate map), [ADR 0004](0004-drawing-covalent-joins.md) (drawing covalent joins, open questions §10.1–10.3), [RFC 0007](../rfcs/0007-initial-extent-and-excision.md) (excised intervals), [RFC 0009](../rfcs/0009-asymmetric-joins-and-flaps.md) (asymmetric joins and flaps)

## 1. Problem

ADR 0004 intentionally deferred four visual problems of advanced nucleic-acid topology:

1. **Pairing loops across an excised interval.** Under RFC 0007 D10, a strand paired with both flanks of an excised interval (`excise-interval`) is stored as two adjacent `Pairing` segments. The renderer previously drew each segment independently, sending two unnecessary ramps back to the travelling molecule's row and leaving an artificial break or stranded stretch where the biology has a continuous loop across the excision junction.
2. **Per-material origin colour (ADR 0004 §10.1).** Every nucleic acid was drawn in the same `--mm-dna` colour, even when an actor declared an explicit `color` or when multiple molecules participated in pairings and covalent joins. Readers could trace links across rows, but could not see at a glance which stretches originated from which molecule (for example, an edited 3′-flap integrated into target DNA in prime editing).
3. **Multi-join routing (ADR 0004 §10.2).** `joinGeometry` computed each link in isolation, so crossing reciprocal joins, joins on both strands at the same coordinate, or multiple nearby joins overlapped on the same curve, and joins spanning across an intermediate nucleic-acid row cut straight through its helix.
4. **Asymmetric joins and flaps (ADR 0004 §10.3).** `markJoined` assumed every joined boundary had both a leaving and an arriving join, so an asymmetric join left its unbonded flap end unlabelled, and joins at terminal boundaries (`at: 0` or `at: length`) left short backbone overshoots beyond the molecule end.

All four must work identically in 2D (`@molecular-motion/svg`) and 3D (`@molecular-motion/three`), while keeping every existing v2–v7 render baseline without explicit nucleic colours byte-identical.

## 2. Decisions

### D1. Pairing loops across an excised interval

In `buildSvgScene` and `interpolateGeometry`, consecutive segments `(left, right)` within the same `ScenePairing` (same travelling and host strands) are bridged by a `ScenePairingLoop` whenever no join claims the inner boundaries and either:

- **Excision on the traveller** (`excisionOn: 'traveller'`): the travelling molecule has an excised interval `{ from: left.traveller.to, to: right.traveller.from }`. The two flanks are covalently adjacent across the excision, so their inner ramps back to the traveller's row are suppressed and `pairingLoopGeometry` connects `left`'s end directly to `right`'s start with a smooth arch bowing away from the host strand.
- **Excision on the host** (`excisionOn: 'host'`): the host molecule has an excised interval connecting the inner boundaries of `left.host` and `right.host`, while the travelling molecule retains the intervening nucleotides `[left.traveller.to, right.traveller.from)` (present and unjoined). Those intervening nucleotides are marked `away` on the traveller's row so they are not drawn twice, both inner ramps are suppressed, and `pairingLoopGeometry` draws a continuous bulging loop out from the host's excision junction and back into `right`.

`pairingLoopGeometry` is exported from `@molecular-motion/svg` so `@molecular-motion/three` renders the exact same continuous loop in 3D (with a gentle `+z` lift at the apex so it clears the host helix).

### D2. Origin colour by nucleic molecule

Material identity determines strand colour, shared across both renderers:

- **Explicit `color` on a nucleic actor** (`actor.color`): automatically activates origin colouring for that molecule's stretches on its own row, on any travelling pairing segment or pairing loop originating from it, and on any covalent join attached to it.
- **Opt-in automatic palette (`SceneOptions.originColors: true`)**: when a host enables `originColors` on a multi-molecule scene whose nucleic acids omit `color`, deterministic harmonious origin colours are assigned to secondary molecules (preserving the primary molecule's theme `--mm-dna`).
- **Backwards compatibility**: when no nucleic acid declares `color` and `originColors` is not set, no inline colour attributes are emitted and every v2–v7 baseline remains byte-identical.
- **Cross-origin joins**: `JoinGeometry` exposes `fromColor` and `toColor`. When the two sides of a join differ in origin colour, SVG splits the cubic Bézier at `t = 0.5` (exact de Casteljau subdivision) so each half carries its side's colour, and Three.js interpolates vertex colours smoothly along the 3D tube from `fromColor` to `toColor`.
- **Shared geometry**: `PairingGeometry.color`, `PairingLoopGeometry.color`, `JoinGeometry.fromColor` / `toColor`, and `SceneNucleicAcid.color` carry origin colour directly in `@molecular-motion/svg`, consumed verbatim by `@molecular-motion/three` (`packages/three/src/strands.ts` and `packages/three/src/nucleic.ts`).

### D3. Deterministic multi-join routing

`joinGeometry` inspects all unbroken joins in `scene.joins` and all rows in `scene.nucleicAcids`:

1. **Proximity clustering**: unbroken joins whose base chord midpoints lie within `36 px` form a connected cluster, ordered deterministically by `join.key`. When a cluster has more than one join, each join receives a centred slot `index − (count − 1) / 2` and offsets its Bézier control points along a canonically oriented unit normal to the chord (`26 px` per lane, scaled cleanly for short chords). Crossing reciprocal pairs, adjacent joins, and co-located top/bottom joins separate cleanly into distinct, non-overlapping curves.
2. **Intermediate row avoidance**: when one or more other nucleic-acid rows lie strictly between `from.y` and `to.y`, the join's control points receive a deterministic lateral bow away from the vertical corridor through the intervening row (`24 + 14 × rows` px).
3. **3D depth separation**: `JoinGeometry` exposes `lane` (the centred cluster slot) so `@molecular-motion/three` also separates clustered links in `z`, preventing 3D tube interpenetration at crossings.
4. **Baseline stability**: when a join is isolated (cluster size 1) and crosses no intermediate row (as in the v7 double Holliday junction resolution where the two links at each junction are separated vertically by ~90 px), `joinGeometry` leaves its control points untouched, keeping the v7 render baseline byte-identical.

### D4. Asymmetric joins and terminal boundaries

- In `markJoined`, each side of a joined boundary is exposed when its join is either **absent** (an unbonded flap end created by an asymmetric join) or **broken**:
  `exposed = [!lower || Boolean(lower.broken), !higher || Boolean(higher.broken)]`.
- For reciprocal joins, both `lower` and `higher` are present, so this reduces identically to ADR 0004's behaviour. For asymmetric joins, the unbonded 3′-flap or 5′-flap automatically receives its covalent `3′` or `5′` end label in both SVG and 3D.
- Joined boundaries at terminal coordinates (`at === 0` or `at === length`) suppress backbone drawing past the molecule's end (`-Infinity` / `+Infinity`) in both `render.ts` and `packages/three/src/strands.ts`, preventing stub overshoots beyond the molecule extent.

## 3. Consequences

- All v2–v7 render baselines stay byte-identical.
- 2D SVG and 3D Three.js share one geometry layer for pairing loops, origin colours, multi-join routing, and asymmetric flaps.
- Transitions (`interpolateGeometry`) preserve pairing loops, origin colours, and cross-fade joins smoothly without snapping.
