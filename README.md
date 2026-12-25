<div align="center">

# Molecular Motion

**Turn YAML into animated molecular biology diagrams.**

[Try the playground](https://molecular-motion.alvaroesteban.dev/app/#/playground) · [Community gallery](https://molecular-motion.alvaroesteban.dev/examples/) · [Wiki](https://github.com/alvaroestebanperez/molecular-motion/wiki) · [Embed](#embed-a-figure) · [Install](#install) · [Reference](#documentation)

<a href="https://molecular-motion.alvaroesteban.dev/examples/dna-repair/"><img src="docs/assets/molecular-motion.gif" width="960" alt="Four steps of DNA repair. As the corresponding YAML is highlighted, PARP1 binds a break in DNA, a PAR chain grows and XRCC1 arrives."></a>

[Read the four-step YAML](#a-mechanism-in-yaml) · [Open the full interactive example](https://molecular-motion.alvaroesteban.dev/app/#/mechanisms/parp1-ssb-repair)

[![CI](https://github.com/alvaroestebanperez/molecular-motion/actions/workflows/ci.yml/badge.svg)](https://github.com/alvaroestebanperez/molecular-motion/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-22d3ee.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6.svg)](https://www.typescriptlang.org/)
[![Status: experimental](https://img.shields.io/badge/status-experimental-f59e0b.svg)](#roadmap)

</div>

Molecular Motion is an open-source TypeScript library for interactive molecular biology visualizations. Describe molecules and events in YAML or JSON. The library lays out the SVG, animates changes in a React player and exports individual steps as SVG or PNG. The [web app](https://molecular-motion.alvaroesteban.dev/app/) also exports [animated GIFs and video](#animated-gif-and-video).

## Try it in your browser

1. Open [PARylation in the playground](https://molecular-motion.alvaroesteban.dev/app/#/playground/example/parp1-ssb-repair/parylation), step seven of the DNA repair example.
2. In the YAML, change `length: 12` under `type: parylate` to `length: 5`. Watch the pink chain get shorter.
3. Choose **Share** → **Copy link**. Open it in another tab to see your version at the same step.

The [viewer](https://molecular-motion.alvaroesteban.dev/app/) includes step explanations, references, downloads and a 3D view. The figures are explanatory models. The schema is experimental and may change before 1.0.

### Share a mechanism

**Share** works in the viewer and the playground. Unchanged examples link to the current example and step by ID. For edits, the browser compresses the full YAML and step number into the URL fragment (after `#`). The app never uploads the document. **Anyone with the link can read the YAML, including comments.** Remove private notes before sharing.

Recipients can edit their own copy and share a new link. Navigating inside the app keeps each draft in memory until you reload or close the tab.

Custom links need browser support for gzip streams. They allow up to 64 KiB before compression and 16,384 encoded characters, 128 actor instances and 256 steps. Use literal colours and avoid YAML aliases. If a messaging app truncates a long link, send the YAML file instead.

## Embed a figure

Choose **Share → Embed** in the [viewer](https://molecular-motion.alvaroesteban.dev/app/) or playground. Pick the starting step, theme and playback options, then choose **Copy code**. Paste the iframe into any page that accepts HTML. The host page needs no JavaScript dependencies.

```html
<iframe
  title="Gene expression and splicing"
  src="https://molecular-motion.alvaroesteban.dev/embed/#/gene-expression/elongation"
  width="100%" height="500" loading="lazy"
  style="border: 0; border-radius: 14px"
></iframe>
```

[Preview this player](https://molecular-motion.alvaroesteban.dev/embed/#/gene-expression/elongation). For a built-in example, use `#/mechanism-id/step-id` or omit the step ID to start at the beginning. Custom embeds use the same compressed, readable YAML as [shared links](#share-a-mechanism). The **Edit** link opens an independent copy at the authored starting step.

Put display options before the fragment, as in `/embed/?theme=dark&autoplay=1#/gene-expression`.

| Option | Behaviour |
| --- | --- |
| `theme=light` or `theme=dark` | Force a theme. By default the player follows the preferred colour scheme. |
| `autoplay=1` | Start playback unless the reader prefers reduced motion. The default is paused. |
| `controls=0` | Hide the toolbar. With autoplay enabled, a play/pause button remains available. |

If your site restricts frames with a Content Security Policy, allow `https://molecular-motion.alvaroesteban.dev/embed/` in `frame-src`.

## Examples

Browse the [community gallery](https://molecular-motion.alvaroesteban.dev/examples/) by topic, molecule or author. Play a figure, edit its YAML, share it or embed it on your site. [Contribute your own mechanism](CONTRIBUTING.md#contribute-a-mechanism) with one YAML file.

| Open in the viewer | What to watch | Source |
| --- | --- | --- |
| [DNA repair](https://molecular-motion.alvaroesteban.dev/app/#/mechanisms/parp1-ssb-repair) | Follow PARP1 from a DNA break to repair. | [YAML](examples/parp1-ssb-repair.yaml) · [Walkthrough](https://molecular-motion.alvaroesteban.dev/examples/dna-repair/) |
| [Gene expression](https://molecular-motion.alvaroesteban.dev/app/#/mechanisms/gene-expression) | Watch RNA grow, leave its template and lose an intron. | [YAML](examples/gene-expression.yaml) · [Walkthrough](https://molecular-motion.alvaroesteban.dev/examples/gene-expression/) |
| [EGFR signalling](https://molecular-motion.alvaroesteban.dev/app/#/mechanisms/egfr-dimerization) | Follow two receptors as they bind their ligands and form a dimer. | [YAML](examples/egfr-dimerization.yaml) · [Walkthrough](https://molecular-motion.alvaroesteban.dev/examples/membrane-receptor/) |
| [Homologous recombination](https://molecular-motion.alvaroesteban.dev/app/#/mechanisms/homologous-recombination) | See proteins coat DNA and a strand invade another duplex. | [YAML](examples/homologous-recombination.yaml) · [Walkthrough](https://molecular-motion.alvaroesteban.dev/examples/protein-dna-interaction/) |
| [cGAS–STING](https://molecular-motion.alvaroesteban.dev/app/#/mechanisms/cgas-sting) | Follow a signal from the cytoplasm to the nucleus. | [YAML](examples/cgas-sting.yaml) · [Walkthrough](https://molecular-motion.alvaroesteban.dev/examples/cell-signaling/) |
| [p53–MDM2](https://molecular-motion.alvaroesteban.dev/app/#/mechanisms/p53-mdm2-feedback) | Step through a negative feedback loop. | [YAML](examples/p53-mdm2-feedback.yaml) · [Walkthrough](https://molecular-motion.alvaroesteban.dev/examples/p53-mdm2-feedback/) |
| [Double Holliday junction](https://molecular-motion.alvaroesteban.dev/app/#/mechanisms/double-holliday-junction) | Trace which strands connect after a crossover. | [YAML](examples/double-holliday-junction.yaml) · [Walkthrough](https://molecular-motion.alvaroesteban.dev/examples/double-holliday-junction/) |

## Install

Choose the packages for your project. The library ships as ES modules and supports Node.js 20+. The player requires React 18+.

```sh
# Interactive figures in a React app
npm install @molecular-motion/core @molecular-motion/react

# Standalone SVG in Node.js or a browser
npm install @molecular-motion/core @molecular-motion/svg
```

See the [React example](#react) or create a standalone figure. Save the following code as `figure.mjs`, then run `node figure.mjs` to generate `binding.svg`.

```js
import { writeFileSync } from 'node:fs'
import { compileMechanism } from '@molecular-motion/core'
import { parseMechanism } from '@molecular-motion/core/yaml'
import { buildSvgScene, exportSvg } from '@molecular-motion/svg'

const definition = parseMechanism(`
schemaVersion: 7
mechanism: { id: binding, name: Protein binding }
actors:
  - { id: dna, type: dna, sites: [{ id: site, at: 50 }] }
  - { id: protein, type: protein, label: Protein }
steps:
  - id: bound
    title: A protein binds DNA
    actions:
      - { type: bind, actor: protein, target: dna.site }
`)

const scene = buildSvgScene(compileMechanism(definition).at('bound'))
writeFileSync('binding.svg', exportSvg(scene))
```

## A mechanism in YAML

This is the four-step definition behind the preview. Click [Playground](https://molecular-motion.alvaroesteban.dev/app/#/playground) and replace the editor contents with this YAML to play it. The [full example](examples/parp1-ssb-repair.yaml) adds the surrounding steps and references.

```yaml
schemaVersion: 7

mechanism:
  id: parp1-ssb-repair
  name: PARP1-mediated SSB repair

compartments: [nucleus]

actors:
  - id: dna
    type: dna
    compartment: nucleus
    nucleic: { length: 60 }   # base pairs; coordinates run 0 … 60
    sites:
      - id: lesion
        type: single-strand-break
        at: 30                # between nucleotides 29 and 30
        strand: top

  - id: parp1
    type: protein
    label: PARP1
    compartment: nucleus
    initial: { activity: inactive }

  - id: xrcc1
    type: protein
    label: XRCC1
    compartment: nucleus

steps:
  - id: damage
    title: Single-strand break
    actions:
      - type: cleave
        target: dna.lesion

  - id: recognition
    title: PARP1 detects the break
    actions:            # a list runs in sequence
      - type: bind
        actor: parp1
        target: dna.lesion
      - type: activate
        actor: parp1
        by: dna

  - id: parylation
    title: PAR synthesis
    actions:
      - type: parylate
        actor: parp1
        length: 9

  - id: recruitment
    title: XRCC1 recruitment
    actions:
      - type: recruit
        actor: xrcc1
        target: parp1
```

The [language guide](docs/language.md) covers coordinates, compartments, actor copies, strand pairing and validation. The [action reference](docs/actions.md) lists the available actions and their fields. The compiler migrates schema versions 1 through 6 automatically.

## React

Save the [four-step example](#a-mechanism-in-yaml) as `mechanism.yaml` alongside this component in a Vite project.

```tsx
import { parseMechanism } from '@molecular-motion/core/yaml';
import { MolecularMechanism } from '@molecular-motion/react';
import source from './mechanism.yaml?raw';

const mechanism = parseMechanism(source);

export function RepairFigure() {
  return (
    <MolecularMechanism
      definition={mechanism}
      initialStep="damage"
      controls
      onStepChange={(snapshot) => {
        console.log(snapshot.step.id);
      }}
      onActorSelect={(actorId) => {
        console.log(actorId);
      }}
    />
  );
}
```

`MolecularMechanism` is a compact, self-contained player. For richer layouts, compose the building blocks the demo dashboard uses:

```tsx
import {
  MechanismStage, PlaybackControls, StepDetails, StepThumbnails, StepTimeline, useMechanismPlayer,
} from '@molecular-motion/react';

function MechanismPage({ definition }) {
  const player = useMechanismPlayer(definition);
  return <>
    <StepTimeline player={player} />
    <MechanismStage mechanism={player.mechanism} stepIndex={player.stepIndex} ghosts={player.upcoming} />
    <PlaybackControls player={player} />
    <StepDetails player={player} />      {/* Explanation · Molecular details · References */}
    <StepThumbnails player={player} />
  </>;
}
```

Consecutive steps morph instead of re-rendering: actors glide to new positions, upcoming actors wait out of focus and come into focus when they appear. Everything is themed through `--mm-*` CSS custom properties and follows `[data-theme=dark]` or the OS preference.

### Visual vocabulary

The same code-native SVG language is available independently of a complete mechanism:

```tsx
import { MolecularGlyph, VisualVocabulary } from '@molecular-motion/react';

<MolecularGlyph item="kinase" />
<MolecularGlyph item="parylation-branched" state="active" />
<VisualVocabulary categories={['dna-damage', 'modifications']} />
```

The built-in catalog covers common catalytic activities, non-catalytic proteins, cofactors, nucleic-acid structures, DNA lesions, PTMs, and compartments. Presentation profiles describe a protein glyph on three independent dimensions, `architecture` (global shape), `fold` and `disorder`, in the visual catalog ([appearance guide](docs/protein-appearances.md)). Inhibited proteins use a soft red contour halo; T-bars mark inhibition actions. Applications can also pass custom catalog entries. See [RFC 0003](docs/rfcs/0003-visual-vocabulary.md).

### Step metadata and references

Each step can carry a `summary`, a `description`, ordered `keyEvents`, and `references` to entries in a top-level `references` list. References are structured identifiers (`pmid`, `doi`, `reactome`, `url`) so they stay resolvable. See [RFC 0002](docs/rfcs/0002-step-references-and-viewer.md) and the [PARP1 example](examples/parp1-ssb-repair.yaml).

JSON definitions can be passed directly. YAML is parsed once into the same typed definition:

```ts
import { compileMechanism } from '@molecular-motion/core';
import { parseMechanism } from '@molecular-motion/core/yaml';

const mechanism = compileMechanism(parseMechanism(yaml));
const state = mechanism.at('recruitment');
```

## Export

### Animated GIF and video

1. Open a mechanism in the [viewer](https://molecular-motion.alvaroesteban.dev/app/#/mechanisms/parp1-ssb-repair) or edit your own in the [playground](https://molecular-motion.alvaroesteban.dev/app/#/playground).
2. Choose **GIF / Video** and pick the format. The full mechanism is selected by default. Try steps 5 through 8 of DNA repair for a short clip of PARP1 binding, PARylation and XRCC1 recruitment.
3. Set the time per step (1–4 seconds), light or dark theme and optional step titles. Select **Download**. You can cancel while the file is rendering.

| Format | Output |
| --- | --- |
| Animated GIF | 800 × 450, looping, with transitions sampled at 10 fps |
| Video | 1280 × 720, 24 fps, silent MP4 (H.264) or WebM (VP9) |

The browser renders locally from the selected steps. Each step takes the chosen time, including its transition, regardless of playback speed or YAML durations. Video needs WebCodecs on HTTPS or localhost. The app prefers MP4, offers WebM if H.264 is unavailable and keeps GIF available if neither video encoder is supported.

### SVG and PNG

Any step can be saved as a figure for a manuscript, slide or poster. `exportSvg` produces a standalone file: styles embedded, the theme resolved (`light` or `dark`, never the viewer's OS preference), an explicit pixel size, no interactive roles, and every animation frozen in its final state. Callouts that the interactive viewer lets overflow the canvas are kept by growing the `viewBox`. In the browser, `exportPng` rasterises that file.

```ts
import { buildSvgScene, exportPng, exportSvg } from '@molecular-motion/svg';

const svg = exportSvg(buildSvgScene(mechanism.at('recruitment')), { theme: 'light', scale: 2 });
const png = await exportPng(svg, { pixelRatio: 2 });   // Blob, browser only
```

Pass `compact: true` for a thumbnail cropped to the action, and `background: false` for a transparent figure. The demo offers both downloads for the current step.

### Figures inlined in a page

A standalone file carries its own stylesheet and one fixed theme. A page that inlines many figures, in light and dark, would repeat both. Two options avoid that:

```ts
import { buildSvgScene, exportCss, exportSvg } from '@molecular-motion/svg';

const figure = exportSvg(buildSvgScene(mechanism.at('recruitment')), { theme: 'auto', styles: false });
// Once per page: <style>{exportCss}</style>
```

- `theme: 'auto'` fixes no colours. One copy of the figure follows the page: `data-theme="dark"` or the class `mm-theme-dark` on an ancestor, else the reader's OS preference.
- `styles: false` leaves the stylesheet out of the figure. The page includes `exportCss` once.

For the seven steps of the gene-expression example this takes the inlined SVG from 576 KB (two themes, a stylesheet in each) to about 208 KB. `theme: 'auto'` is for inlined figures: a file opened on its own, or used as an image, has no page to follow and is drawn light.

## Documentation

**[Explore the wiki](https://github.com/alvaroestebanperez/molecular-motion/wiki)** or [read the guides in this repository](docs/wiki/Home.md).

- [Make your first animation in five minutes](docs/wiki/Getting-Started.md) and [write a mechanism from scratch](docs/wiki/YAML-Guide.md).
- [Teach with three interactive exercises](docs/wiki/Biological-Tutorials.md) and [export a clip for class](docs/wiki/Export-and-Share.md).
- [Build with React or Node.js](docs/wiki/Developer-Guide.md) and [troubleshoot common problems](docs/wiki/FAQ.md).

### Technical reference

- [The language](docs/language.md): every part of a mechanism document.
- [Actions](docs/actions.md): every action a step can contain, generated from the compiler.
- [Protein appearances](docs/protein-appearances.md), [modification profiles](docs/modification-visual-profiles.md) and [membranes in scenes](docs/membrane-scenes.md): how the renderer draws them.
- [RFCs](docs/rfcs/) and [ADRs](docs/adr/): the design decisions behind the language and the drawing.
- [Examples on the website](https://molecular-motion.alvaroesteban.dev/examples/), and the [visual language](https://molecular-motion.alvaroesteban.dev/app/#/visual-language) catalog.


## Architecture

```text
YAML / JSON
    │
    ▼
parse + semantic validation       @molecular-motion/core
    │
    ▼
deterministic timeline reducer    @molecular-motion/core
    │
    ▼
framework-neutral scene graph     @molecular-motion/svg
    │
    ├──► SVG string
    │
    ├──► React player             @molecular-motion/react
    │
    └──► three.js figure          @molecular-motion/three
```

| Package | Responsibility | Browser required? |
| --- | --- | --- |
| `@molecular-motion/core` | Schema, YAML/JSON parsing, validation, compilation, timeline snapshots | No |
| `@molecular-motion/svg` | Automatic layout, scene graph, accessible SVG output | No |
| `@molecular-motion/react` | Player state, controls, selection, autoplay, React lifecycle | Yes |
| [`@molecular-motion/three`](packages/three/README.md) | Optional three.js renderer of the same scenes. Not on npm yet | Yes, with WebGL 2 |
| `@molecular-motion/demo` | Editable playground and integration example | Yes |

During compilation, actions are applied once in step order and an immutable snapshot is stored at each step boundary. Seeking retrieves the precomputed snapshot in O(1), and the renderer derives the scene from that state. This makes navigation deterministic and keeps scientific state independent from transient animation state.

## Run locally

```sh
git clone https://github.com/alvaroestebanperez/molecular-motion.git
cd molecular-motion
npm ci
npm run dev
```

## Contributing

- **Teach or study biology?** [Submit a mechanism](https://github.com/alvaroestebanperez/molecular-motion/issues/new?template=mechanism.yml) with a reference, the key steps and the part that is hard to explain in a static figure.
- **Found a scientific error?** Include the example, step and a primary source or review in your report.
- **Write code?** See [CONTRIBUTING.md](CONTRIBUTING.md) and run `npm run check` before opening a pull request.

## Roadmap

- [x] Versioned YAML/JSON schema and semantic validation
- [x] Deterministic, seekable mechanism state
- [x] Automatic SVG layout with manual position overrides
- [x] Keyboard-accessible React player with reduced-motion support
- [x] Live YAML editor and searchable community gallery
- [x] Sequential and parallel action groups within a step
- [x] Extensible action registry, compartments, and typed actor state
- [x] Nucleic-acid coordinates, strand polarity, resection, synthesis and unwinding ([RFC 0004](docs/rfcs/0004-nucleic-acid-geometry.md))
- [x] Pairing between nucleic-acid molecules: strand invasion, displaced strands, synthesis on another molecule ([RFC 0006](docs/rfcs/0006-nucleic-acid-pairing.md))
- [x] Nucleic acids that begin partial, and internal excision with resealing, in the core ([RFC 0007](docs/rfcs/0007-initial-extent-and-excision.md))
- [x] Drawing an excised interval: the molecule closes about its centre, and the closure is animated ([ADR 0002](docs/adr/0002-drawing-excision.md))
- [x] Compartment-aware layout: an actor's resolved compartment decides the band it is drawn in, nucleic acids included ([ADR 0003](docs/adr/0003-compartment-aware-layout.md))
- [ ] Pairing loops across a junction
- [x] Covalent continuity between molecules, in the core: reciprocal reconnection of strands, so a junction can be resolved as a crossover or a non-crossover ([RFC 0008](docs/rfcs/0008-covalent-continuity.md))
- [x] Drawing joined strands: a link for every covalent bond between two molecules, and a cross-fade when one appears ([ADR 0004](docs/adr/0004-drawing-covalent-joins.md))
- [ ] A colour per molecule of origin and a layout of the products of a reconnection; routing of links that crowd; flaps and other joins without a reciprocal
- [x] Actor copies, interaction graph with interfaces, and footprint occupancy on nucleic acids ([RFC 0005](docs/rfcs/0005-assemblies-and-occupancy.md))
- [x] Per-step references, key events, and summaries
- [x] Review-figure SVG language: helix with depth, molecular surfaces, lesion states, PAR chains, callouts
- [x] Dashboard viewer: timeline, animated stage, step details, thumbnails, light/dark themes
- [x] Optional three.js renderer, and a 2D/3D switch in the viewer
- [x] Share editable mechanisms at a specific step by URL
- [x] Embed interactive figures in HTML with an iframe
- [ ] Camera actions and scene-anchored annotations
- [ ] Themes and renderer/action plugin APIs
- [ ] Framework-agnostic Web Component
- [x] Export to standalone SVG and PNG
- [x] Export animated GIF and video from the viewer and playground
- [ ] Visual editor and schema-aware YAML language service
- [x] Published npm packages: [`@molecular-motion/core`](https://www.npmjs.com/package/@molecular-motion/core), [`@molecular-motion/svg`](https://www.npmjs.com/package/@molecular-motion/svg) and [`@molecular-motion/react`](https://www.npmjs.com/package/@molecular-motion/react)
- [ ] Stable `1.0` schema

See an important biological primitive missing? [Open a proposal](https://github.com/alvaroestebanperez/molecular-motion/issues/new) describing the concept independently from its desired animation.

## License

[MIT](LICENSE) · [Changelog](CHANGELOG.md)
