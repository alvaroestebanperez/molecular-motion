# RFC 0009 — Asymmetric covalent joins and flaps

- **Status:** Accepted and implemented in the core.
- **Builds on:** [RFC 0004](0004-nucleic-acid-geometry.md) (coordinates, strand polarity), [RFC 0006](0006-nucleic-acid-pairing.md) (pairings), [RFC 0007](0007-initial-extent-and-excision.md) (excision, initial strand state), [RFC 0008](0008-covalent-continuity.md) (directed joins in `state.joins`, `covalentSuccessor`, `covalentPredecessor`, `covalentStrands`, `productsOf`, `bondAt`)
- **Schema:** `schemaVersion: 8`

## 1. Problem

RFC 0008 introduced `MechanismState.joins`, a set of directed 5′→3′ covalent bonds `{ from, to }` between boundaries of two nucleic acids, and deliberately restricted schema v7 to reciprocal pairs written by `reconnect-strands` (RFC 0008 §2, §4.3, X5). Its open questions (§10.3) and biology notes (§13) explicitly left **a single directed join without its reciprocal partner** for a follow-up RFC.

Without non-reciprocal directed joins, several fundamental nucleic-acid topologies remain inexpressible:

1. **3′-flaps and 5′-flaps** — e.g. CRISPR prime editing, where a nicked non-target strand is extended 5′→3′ by a reverse transcriptase copying a pegRNA template to form an edited 3′-flap, coexisting with the displaced unedited 5′-flap before FEN1 cleavage and LIG1 ligation.
2. **Asymmetric junction resolution** — non-canonical resolvases (MUS81–EME1, SLX1–SLX4) producing gapped and flapped duplexes prior to flap processing and ligation.
3. **End-to-end and insert ligation** — joining a terminal 3′ end (`at: length` on `top`, `at: 0` on `bottom`) of one nucleic acid to an internal or terminal 5′ end (`at: 0` on `top`, `at: length` on `bottom`) of another without requiring a homology alignment between the two boundaries or a reciprocal swap.

The underlying state shape of RFC 0008 (`StrandJoin = { from: StrandPoint; to: StrandPoint }`) and the adjacency functions (`bondFrom`, `bondInto`, `covalentSuccessor`, `covalentPredecessor`, `covalentStrands`, `productsOf`, `bondAt`) already model directed single bonds cleanly. What is missing is a primitive that writes and removes a single directed join, and the rules for the free ends that an asymmetric join exposes.

## 2. Scope

- **One new primitive: `join-strands`** — creates (or with `remove: true`, removes) a single directed 5′→3′ covalent join `{ from, to }` between two compatible boundaries on two different nucleic acids running in the same strand polarity.
- **Relaxation of RFC 0008 X5** — in schema v8, `state.joins` may hold single directed joins without their reciprocal partner. Invariant X3 (at most one outgoing join from any boundary, at most one incoming join to any boundary) remains strictly enforced so `covalentSuccessor` and `covalentPredecessor` remain total, inverse functions.
- **Terminal boundaries** — unlike `reconnect-strands` (which requires all four flanking nucleotides around both boundaries), `join-strands` requires only the two nucleotides participating in the bond (`fivePrimeSide(from)` and `threePrimeSide(to)`), so terminal ends (`at: 0` and `at: length`) can be ligated directly.
- **Resection of exposed 5′-flaps** — `resect` may act on a free 5′ end left exposed at a boundary where an asymmetric `from`-join leaves no incoming bond, without requiring a break lesion that would sever the intact join.
- **Schema version bump (`schemaVersion: 8`)** with lossless automatic migration `migrateV7` (`v1..v7 → v8`).

Explicitly **outside** scope:

- joins within a single molecule (circularisation or inversion inside one actor);
- new physical-product actor identities (RFC 0008 D9 stays unchanged);
- occupancy footprints spanning across a join boundary.

## 3. State representation

No change to `MechanismState.joins` (RFC 0008 §4.1, D2). Each entry remains a directed 5′→3′ bond:

```ts
interface StrandPoint { acid: string; strand: StrandId; at: number }
interface StrandJoin { from: StrandPoint; to: StrandPoint }
```

A single join `{ from: P, to: Q }` bonds `fivePrimeSide(P)` (its 3′ end) to `threePrimeSide(Q)` (its 5′ end). Its immediate topological effects follow directly from RFC 0008 §4.2:

- `covalentSuccessor(fivePrimeSide(P)) === threePrimeSide(Q)` and `covalentPredecessor(threePrimeSide(Q)) === fivePrimeSide(P)`.
- If `threePrimeSide(P)` exists and no join has `to = P`, then `bondInto(P)` is `undefined`: `threePrimeSide(P)` is a **free 5′ end** (a 5′-flap).
- If `fivePrimeSide(Q)` exists and no join has `from = Q`, then `bondFrom(Q)` is `undefined`: `fivePrimeSide(Q)` is a **free 3′ end** (a 3′-flap).

If a second directed join later arrives at `P` (e.g. `flap.top@18 → dna.top@31`, or a reciprocal join `sister.top@22 → dna.top@22`), X3 still holds because `P` is `from` of at most one join and `to` of at most one join.

## 4. The `join-strands` primitive

```yaml
- { type: join-strands, from: dna.nick, to: flap.start, by: pe2 }
- { type: join-strands, from: flap.end, to: dna.flap-end, by: lig1 }
- { type: join-strands, from: dna.nick, to: flap.start, remove: true }
```

### Fields

| Field | Required | Value | Meaning |
|---|---|---|---|
| `from` | yes | `actor.site` | Point site (`at`) whose 5′-side nucleotide (`top: at − 1`, `bottom: at`) donates its 3′ end. |
| `to` | yes | `actor.site` | Point site (`at`) whose 3′-side nucleotide (`top: at`, `bottom: at − 1`) donates its 5′ end. |
| `strand` | | `top`, `bottom` | Strand to join, the same on both molecules. Required when a site is `both` or unstranded. |
| `remove` | | `boolean` | When `true`, removes the existing directed join `{ from, to }` instead of creating one. |

### Static validation

1. Both `from` and `to` must be point sites (`at`) of nucleic acids (`dna` or `rna`).
2. `from` and `to` must belong to **different molecules**.
3. Strand compatibility matches RFC 0008: both ends must lie on the same strand name (`top` or `bottom`; a single-stranded molecule has only `top`).
4. **No alignment is required.** Non-reciprocal ligation and flap attachment frequently connect ends of molecules that are not aligned at the join boundary (such as a newly synthesised 3′-flap attached at a nick, or end-to-end ligation).

### Dynamic checks and atomicity

When creating a join (`remove` falsy):

1. Both molecules must be present and both sites extant (`requireExtantSite`).
2. The two participating nucleotides — `fivePrimeSide(from)` and `threePrimeSide(to)` — must exist: within `[0, length)`, neither `missing` nor `excised`. The opposite sides of `from` and `to` are **not** required to exist, so terminal ends (`at: 0` and `at: length`) are valid.
3. **X3 uniqueness:** no existing join may already leave `from`, and no existing join may already arrive at `to`.
4. **Atomic break clearing:** as in `reconnect-strands`, any single-strand break lesion on `strand` at `from` or `to` is cleared because the old bond no longer exists; a break lesion that also cuts the other strand fails rather than half-clearing.

When removing a join (`remove: true`):

1. Both molecules must be present and the exact directed join `{ from, to }` must exist in `state.joins`.
2. That single directed join is removed; any other joins (including a reciprocal partner if present) remain untouched. If `state.joins` becomes empty, the property is deleted (RFC 0008 X9).
3. Any single-strand break lesion on `strand` at the site naming the removed bond is cleared (failing if the lesion also cuts the other strand).

## 5. Interaction with existing actions

- **`cleave` and `ligate`**: unchanged in principle (RFC 0008 §6.1). `cleave` at the site naming a joined bond (`from` on `top`, `to` on `bottom`) sets the break lesion on that site without deleting `state.joins`, so `ligate` can reseal it. `ligate` additionally refuses if the bond named by the site has no partner across the boundary (`bondFrom` is `undefined` on `top`, or `bondInto` is `undefined` on `bottom`), preventing ligation of a flap end whose former neighbour is covalently joined elsewhere.
- **`resect`**:
  - When the site carries a break lesion, behaviour is identical to RFC 0008 §6.2.
  - When the site carries **no** break lesion, if the boundary has an asymmetric `from`-join and no `to`-join (`bondInto(point) === undefined`), then `threePrimeSide(point)` is an unbonded free 5′ end (a 5′-flap). `resect` removes nucleotides 5′→3′ from that exposed 5′ end on the site's own molecule without disturbing the intact join leaving `from`.
- **`reconnect-strands`**: refuses if either boundary already participates in a non-reciprocal join (it only undoes a full reciprocal pair where both `a → b` and `b → a` are present).
- **`extend`, `excise-interval`, `degrade`, `translocate`**: unchanged from RFC 0008 §6.2–§6.4.

## 6. Invariants

All invariants of RFC 0008 hold with X2 and X5 refined for schema v8:

- **X2 (v8).** A join connects strands of the same name of two different molecules. Reciprocal reconnections (`reconnect-strands`) additionally require a `same`-orientation alignment putting the boundaries opposite each other; asymmetric joins (`join-strands`) do not.
- **X3 (unchanged).** Every boundary is `from` of at most one join and `to` of at most one join; `covalentSuccessor` and `covalentPredecessor` are exact inverses over all present nucleotides.
- **X5 (v8).** Reciprocal pairs are written by `reconnect-strands`; single directed joins are written by `join-strands`. Both coexist in `state.joins`.
- **X9 (unchanged).** Documents of schema v1–v7 without `join-strands` produce identical snapshots.

## 7. Migration v7 → v8

- Purely additive. `migrateV7` bumps `schemaVersion` from `7` to `8` without altering any other field.
- `packages/core/schema.v7.json` archives the v7 JSON Schema; `packages/core/schema.json` carries `$id: https://molecular-motion.alvaroesteban.dev/schema/v8.json` and `CURRENT_SCHEMA_VERSION = 8`.
- All v1–v7 fixtures migrate losslessly and preserve their semantic and render baselines.
