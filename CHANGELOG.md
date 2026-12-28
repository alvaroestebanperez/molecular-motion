# Changelog

The packages, `@molecular-motion/core`, `@molecular-motion/svg`, `@molecular-motion/react`, `@molecular-motion/element` and `@molecular-motion/three`, are versioned and released together.

Before `1.0` the schema is not stable. A new `schemaVersion` may arrive in a minor release; documents written for an earlier one keep loading, migrated automatically.

## 0.5.0

**`schemaVersion: 8`: asymmetric strand joins and flaps, semantic step focus, scene-anchored annotations, interactive 3D everywhere and a guided Playground.** Documents written for `schemaVersion` 1 to 7 are migrated automatically and existing SVG baselines stay byte-identical. [Release notes](docs/releases/v0.5.0.md).

### Packages

- **`schemaVersion: 8`: asymmetric joins and flaps** ([RFC 0009](docs/rfcs/0009-asymmetric-joins-and-flaps.md)) in `@molecular-motion/core`:
  - New primitive `join-strands` creates or removes (`remove: true`) a single directed covalent join `{ from, to }` without requiring a reciprocal partner or alignment, enabling 3′-flaps, 5′-flaps and asymmetric ligations. `resect` supports exposed 5′-flaps at asymmetric joins.
  - `migrateV7` is exported, and `schema.v7.json` is archived.
- **Step focus and scene-anchored annotations** ([RFC 0010](docs/rfcs/0010-step-focus-and-annotations.md), [ADR 0006](docs/adr/0006-drawing-focus-and-annotations.md)) across `@molecular-motion/core`, `@molecular-motion/svg` and `@molecular-motion/three`:
  - Optional `step.focus` (`actors`, `target`, `span`) frames biological entities smoothly in both SVG (`viewBox` interpolation in `@molecular-motion/svg/dom` and `exportSvg`) and 3D (`frameScene`), respecting `prefers-reduced-motion`.
  - Optional `step.annotations` (`target`, `text`, `emphasis: 'note' | 'alert'`) anchors callouts to actors, copies, sites or spans through the anti-overlap solvers in 2D and 3D and includes them in `describeScene`.
- **Pairing loops, origin colour and multi-join routing** ([ADR 0005](docs/adr/0005-pairing-loops-and-origin-colour.md)) in `@molecular-motion/svg` and `@molecular-motion/three`:
  - A strand paired across both flanks of an excised interval is now drawn as a continuous pairing loop in 2D and 3D.
  - Explicit `color` on nucleic acids (or `originColors`) preserves molecule-of-origin colour across reconnections and flaps in both renderers.
  - Multiple nearby or crossing joins are separated deterministically in `joinGeometry` and in 3D depth.
- **`@molecular-motion/three`**:
  - Actor selection by clicking meshes or pill labels (`onSelectActor`, `selectActor()`, `selectedActor`, `Escape` to clear, subtle emissive/halo highlight).
  - Optional `zoom` (`zoom: true` with safe distance bounds and dynamic fog).
  - PNG capture (`toDataURL()` and `capturePng()`) without keeping `preserveDrawingBuffer` enabled permanently.
- **`@molecular-motion/element`**:
  - Optional 3D mode on `<molecular-motion>`: `view="2d" | "3d"`, `registerThreeRenderer()` / `hasThreeRenderer()`, a 2D/3D switch inside Shadow DOM with theme/selection sync and silent SVG fallback without WebGL. The standalone CDN file remains self-contained and free of `three`.

### Website and documentation

- **3D by default across the site**: the viewer, playground, landing page, example walkthroughs, community gallery Play modal and `/embed/` iframe now start in 3D (with a 2D/3D switch, `?view=2d` embed option, 3D actor selection and silent SVG fallback when WebGL 2 is unavailable).
- **Seven new examples** (15 mechanisms in the gallery): `nhej-repair.yaml`, `dna-replication.yaml`, `mapk-cascade.yaml`, `intrinsic-apoptosis.yaml`, `translation-initiation.yaml`, `prime-editing.yaml` and `nucleotide-excision-repair.yaml`.
- **Guided Playground**: schema-aware YAML autocomplete (`Ctrl+Space` / `Suggest`) with dynamic actor/site/compartment symbols, clickable line diagnostics, four biological starter templates (**New from template**), guided `+ Actor` / `+ Step` / `+ Action` builders writing directly to the YAML, and **Copy AI prompt**.
- Improved Search Console snippets, `/app/` structured data and wiki cross-links.

## 0.4.0

A figure can go in any web page with one HTML tag, and be drawn in 3D. The document schema remains at version 7, and nothing in the existing packages changes for code written for 0.3. [Release notes](docs/releases/v0.4.0.md).

0.3.1 was prepared but never published, so on npm this release also brings the changes listed under it.

### Packages

- New package `@molecular-motion/element`: the `<molecular-motion>` tag plays a mechanism, inline or from a file, in any wiki, static site or HTML page, without React or an iframe. It comes as modules for bundlers and as one file for a CDN. The [embedding guide](docs/wiki/Embed-Web-Component.md) covers Astro, Docusaurus, Hugo, MkDocs and MediaWiki.
- New optional package `@molecular-motion/three`: draws a scene with three.js, with proteins as surfaces, a right-handed double helix, lipid bilayers and labels that place themselves. SVG remains the renderer for export, thumbnails and browsers without WebGL.
- New entry `@molecular-motion/svg/dom`, with what the two players share and no framework: `createFigure`, `patchSvg`, step timing, canvas sizes and player styles. The code moved there from `@molecular-motion/react`, whose exports and behaviour have not changed.
- `@molecular-motion/svg` exports the geometry another renderer needs (`helixY`, `strandRelaxation`, `actorParticles`, `actorChainGeometry`, `joinGeometry`, `coordinateMapOf`, `smallMoleculeGeometry` and others). What it draws has not changed.

### Website and documentation

- The mechanism viewer has a 2D/3D switch. three.js is only downloaded when a reader chooses 3D, and downloads still use the SVG figure.
- New example, `examples/crispr-cas9.yaml`, with its own page on the website: Cas9 and its guide RNA find a PAM, form an R-loop and cut both strands.
- The website has a new social card, which shows a figure next to the YAML that draws it.
- The README is shorter. Export, sharing, embedding and React details moved to the [wiki guides](docs/wiki/Home.md), and the full [roadmap](docs/roadmap.md) has its own page.

## 0.3.1

Not published on npm: its package changes arrive with 0.4.0.

The npm packages include validation and player fixes. The document schema remains at version 7. [Release notes and interactive examples](docs/releases/v0.3.1.md).

### Packages

- The player exposes selectable actors to assistive technology and keeps the auto-play switch labelled on narrow screens.
- The player reports each step change once, even when a parent recreates its callback. After an edit removes the current step, navigation resumes from the last remaining step.
- The compiler rejects changes to sites on absent nucleic acids. `partnerOf` reports their strands as absent until synthesis, and again after degradation.
- Validation enforces the registry's eight-expansion limit for custom aliases and reports the authored action path for recursive aliases.
- Validation now checks display fields before rendering. Quote numeric labels to keep them as strings.
- Package descriptions, keywords and READMEs describe the TypeScript library and SVG output.

### Website and documentation

- The [Molecular Motion wiki](https://github.com/alvaroestebanperez/molecular-motion/wiki) includes a first animation, classroom exercises, a YAML walkthrough and guides for exporting, embedding and developing figures.
- The community gallery at `/examples/` lets visitors filter mechanisms, play them, edit or download the YAML and copy a link or iframe. Each example file generates a preview and a page with author credit and scientific references.
- The viewer and playground export a whole mechanism or a range of steps as a looping GIF or silent video (MP4 or WebM, depending on browser support). Choose the time per step, theme and optional step titles. Rendering runs locally and can be cancelled.
- **Share → Embed** generates an iframe for an example or edited YAML. The standalone player supports a starting step, light and dark themes, optional controls and autoplay that respects reduced motion.
- The viewer and playground can share an editable mechanism at the current step. Built-in examples use short links. Edited YAML travels in the URL fragment without a backend.
- The playground reports invalid labels and other malformed display fields at their YAML paths. Correcting a field restores the preview. “Skip to content” moves focus without changing the route or losing edits.
- The website has pages that can be read without JavaScript: a landing at `/`, and examples at `/examples/`, with `sitemap.xml`, `robots.txt`, canonical URLs and structured data. The viewer and the playground moved to `/app/`; links to `/#/…` are sent on to `/app/#/…`.
- Three more examples have a page on the website: gene expression (transcription and splicing), membrane receptor signalling (EGFR) and cell signalling (cGAS–STING).

## 0.3.0

**`schemaVersion: 7`: two molecules can exchange strands, and the viewer draws it.** `reconnect-strands` makes one strand of each of two molecules continue as the other, so a double Holliday junction can be resolved as a crossover or a non-crossover, and each covalent bond between two molecules is drawn as a link.

Nothing breaks: documents with `schemaVersion` 1 to 6 are migrated automatically and render as before, with one correction to the drawing of a ligated strand (below).

- **`schemaVersion: 7`: covalent continuity between molecules** ([RFC 0008](docs/rfcs/0008-covalent-continuity.md)), in `@molecular-motion/core` only. Documents with `schemaVersion` 1 to 6 are migrated automatically, and produce the snapshots they produced before.
  - New primitive `reconnect-strands`: at two point sites that an alignment puts opposite each other, one strand of each of two molecules continues as the other. It clears a break at either site, and applied again at the same sites it undoes itself. With it a double Holliday junction can be resolved as a crossover or as a non-crossover.
  - New state `joins` in a snapshot: directed covalent bonds between strands of different molecules. It is absent while there are none. No nucleotide moves and no coordinate is renumbered.
  - New derived readings, exported from core: `covalentSuccessor`, `covalentPredecessor`, `covalentStrands`, `productsOf`, `joinedTo`, `bondAt` and `nucleotidePresent`.
  - `resect` and `extend` stop at a join, `excise-interval` is refused over or beside one, and `degrade` of a joined molecule is refused. `translocate` is unchanged.
  - `migrateV6` is exported, and the schema of version 6 is archived as `schema.v6.json`.
- **Joined strands are drawn** ([ADR 0004](docs/adr/0004-drawing-covalent-joins.md)), in `@molecular-motion/svg` and `@molecular-motion/react`. A document without joins renders exactly as before.
  - Every molecule stays on its own row, and a link draws each covalent bond between two molecules, in place of the backbone that used to run through that boundary. A crossover and a non-crossover are now different figures.
  - A strand drawn beside a pairing partner that a join continues ends at the link, and no longer eases back to its own row.
  - A break at a joined bond removes its link, and labels the two ends it exposes with their 5′ and 3′, each where its own molecule is drawn.
  - A step that adds or removes a join cross-fades between the two drawings. `describeScene` says which strand continues as which.
  - A scene carries `joins`, and the markup a `joins` layer, only when there are any. `nucleicLayerMarkup` also returns `joins`.
  - Not done: a colour per molecule of origin, any layout of the products, and routing of links that cross or crowd.
- New example, `examples/double-holliday-junction.yaml`, in the demo and the playground: a break repaired through a double Holliday junction and resolved as a crossover with `reconnect-strands`.
- **Fixed: a ligated strand was still drawn with a free end where newly made nucleotides stop.** The 3′ end of a `nascent` stretch is drawn as a free end only while the break that owns that nick is unsealed: a point site with a break on that strand, at the end or at the start of the run of new nucleotides that reaches it. After `ligate` the strand is drawn continuous, and one drawn beside a pairing partner eases back to its own row. `nascent` itself is unchanged and is still drawn as new. Of the documents in this repository only the double Holliday junction is drawn differently, from its ligation on. The strand end moves to its row over the transition, like any other change of strand geometry.
- The JSON Schemas are published at `https://molecular-motion.alvaroesteban.dev/schema/v<n>.json`, and every schema names that address as its `$id`. The previous `$id` pointed to a domain that served nothing. `SCHEMA_BASE_URL` is exported from core.

## 0.2.0

**Breaking: `parseMechanism` moves to `@molecular-motion/core/yaml`.**

```diff
- import { compileMechanism, parseMechanism } from '@molecular-motion/core';
+ import { compileMechanism } from '@molecular-motion/core';
+ import { parseMechanism } from '@molecular-motion/core/yaml';
```

Nothing else changes: the function, its arguments and what it returns are the same, and so are the language and every figure.

Why: the main entry of core imported the YAML parser, and a bundler kept it in every page that used core, `svg` or `react`, even one that never parsed YAML. The main entry now imports no package at all. A page that receives its mechanisms already parsed loads no parser, without a rule of its own: about 39 KB less (11 KB gzip). A page that parses YAML imports the new entry, and only then is the parser loaded.

- The main entry keeps `compileMechanism` and `validateMechanism`, which take a parsed document.
- `@molecular-motion/svg` and `@molecular-motion/react` use only the main entry.
- The rule 0.1.1 needed (`treeshake.moduleSideEffects` or similar) can be removed.

## 0.1.1

Lighter pages for sites that inline figures. No change to the language or to how anything is drawn.

- **`exportSvg` with `theme: 'auto'`** fixes no colours, so one inlined copy of a figure serves the light and the dark theme of the page. The default is unchanged: a standalone file with its theme resolved.
- **`exportSvg` with `styles: false`** leaves the stylesheet out of the figure, and **`exportCss`** is that stylesheet, to be included once per page.
- **`"sideEffects": false`** in the three packages. None of them does anything when imported, so bundlers can drop the parts of them a page does not use.

Known limit: this does not remove the YAML parser. The main entry of `@molecular-motion/core` imports `yaml`, and `yaml` does not declare itself free of side effects, so a bundler keeps it in any page that imports core, `svg` or `react`, even one that never parses YAML. That is about 39 KB minified (11 KB gzip). Until core has an entry without it, a site that wants it gone needs its own rule, for example `treeshake.moduleSideEffects` in Rollup or Vite.

## 0.1.0

The first release. It fixes `schemaVersion: 6` as the current language.

### Language (`@molecular-motion/core`)

- Mechanisms in YAML or JSON: actors (`dna`, `rna`, `protein`, `molecule`, `complex`), sites, compartments, and steps made of actions that run in sequence or in parallel.
- An extensible action registry. A small set of primitives defines every state change, and biological verbs are aliases of them. `schema.json` is generated from the registry.
- Compilation folds every step once into immutable snapshots, so seeking is O(1) and deterministic. Impossible sequences are rejected: binding a degraded actor, ligating a site with no break.
- Nucleic acids with interbase coordinates and strand polarity: resection, templated synthesis, unwinding and annealing ([RFC 0004](docs/rfcs/0004-nucleic-acid-geometry.md)).
- Copies of an actor, an interaction graph with interfaces and valence, and footprint occupancy on nucleic acids ([RFC 0005](docs/rfcs/0005-assemblies-and-occupancy.md)).
- Base pairing between molecules through declared alignments: strand invasion, synthesis on another molecule ([RFC 0006](docs/rfcs/0006-nucleic-acid-pairing.md)).
- Nucleic acids that begin partial, and `excise-interval`, which removes an internal interval and joins its flanks without renumbering coordinates ([RFC 0007](docs/rfcs/0007-initial-extent-and-excision.md)).
- Documents with `schemaVersion` 1 to 5 are migrated automatically.

### Figures (`@molecular-motion/svg`)

- Automatic layout and an accessible SVG of each step, without a browser. Export to a standalone SVG, and to PNG in a browser.
- A code-native visual language: helix with depth, protein surfaces, small molecules, lesions, modifications, callouts.
- Membranes, with actors that span them, and compartments drawn as bands. An actor's resolved compartment decides the band it is drawn in, nucleic acids included ([ADR 0003](docs/adr/0003-compartment-aware-layout.md)).
- An excised interval is drawn closed, with its flanks joined at a junction mark ([ADR 0002](docs/adr/0002-drawing-excision.md)).
- Geometry between two steps, for hosts that animate ([ADR 0001](docs/adr/0001-nucleic-geometry-animation.md)).

### Player (`@molecular-motion/react`)

- `MolecularMechanism`, a self-contained player, and the building blocks of a dashboard: stage, timeline, playback controls, step details and thumbnails.
- Steps morph into one another. Keyboard accessible, with light and dark themes, and no animation under `prefers-reduced-motion`.

### Known limits

- The schema will change before `1.0`.
- A scene draws one membrane. Moving between two membrane compartments relabels it.
- A strand paired with both flanks of an excised interval is drawn as two pairings, without the loop between them.
- Figures are explanatory models. They carry no stoichiometry or kinetics, and are not clinical decision tools.
