# Roadmap

The [README](../README.md#roadmap) lists the next goals. This page keeps the detail: what is still open and what the project already does. The [changelog](../CHANGELOG.md) says which release each change arrived in.

## Open

- Pairing loops across a junction
- A colour per molecule of origin and a layout of the products of a reconnection; routing of links that crowd; flaps and other joins without a reciprocal
- Camera actions and scene-anchored annotations
- Themes and renderer/action plugin APIs
- Visual editor and schema-aware YAML language service
- Stable `1.0` schema

## Done

- Versioned YAML/JSON schema and semantic validation
- Deterministic, seekable mechanism state
- Automatic SVG layout with manual position overrides
- Keyboard-accessible React player with reduced-motion support
- Live YAML editor and searchable community gallery
- Sequential and parallel action groups within a step
- Extensible action registry, compartments, and typed actor state
- Nucleic-acid coordinates, strand polarity, resection, synthesis and unwinding ([RFC 0004](rfcs/0004-nucleic-acid-geometry.md))
- Pairing between nucleic-acid molecules: strand invasion, displaced strands, synthesis on another molecule ([RFC 0006](rfcs/0006-nucleic-acid-pairing.md))
- Nucleic acids that begin partial, and internal excision with resealing, in the core ([RFC 0007](rfcs/0007-initial-extent-and-excision.md))
- Drawing an excised interval: the molecule closes about its centre, and the closure is animated ([ADR 0002](adr/0002-drawing-excision.md))
- Compartment-aware layout: an actor's resolved compartment decides the band it is drawn in, nucleic acids included ([ADR 0003](adr/0003-compartment-aware-layout.md))
- Covalent continuity between molecules, in the core: reciprocal reconnection of strands, so a junction can be resolved as a crossover or a non-crossover ([RFC 0008](rfcs/0008-covalent-continuity.md))
- Drawing joined strands: a link for every covalent bond between two molecules, and a cross-fade when one appears ([ADR 0004](adr/0004-drawing-covalent-joins.md))
- Actor copies, interaction graph with interfaces, and footprint occupancy on nucleic acids ([RFC 0005](rfcs/0005-assemblies-and-occupancy.md))
- Per-step references, key events, and summaries
- Review-figure SVG language: helix with depth, molecular surfaces, lesion states, PAR chains, callouts
- Dashboard viewer: timeline, animated stage, step details, thumbnails, light/dark themes
- Optional three.js renderer, and a 2D/3D switch in the viewer
- Share editable mechanisms at a specific step by URL
- Embed interactive figures in HTML with an iframe
- Framework-agnostic Web Component: the `<molecular-motion>` tag, for wikis and static sites
- Export to standalone SVG and PNG
- Export animated GIF and video from the viewer and playground
- Published npm packages: [`@molecular-motion/core`](https://www.npmjs.com/package/@molecular-motion/core), [`@molecular-motion/svg`](https://www.npmjs.com/package/@molecular-motion/svg), [`@molecular-motion/react`](https://www.npmjs.com/package/@molecular-motion/react), [`@molecular-motion/element`](https://www.npmjs.com/package/@molecular-motion/element) and [`@molecular-motion/three`](https://www.npmjs.com/package/@molecular-motion/three)
