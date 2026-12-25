<div align="center">

# Molecular Motion

**Mermaid for molecular biology: turn YAML into interactive, animated SVG (and optional 3D) diagrams.**

[**Try the playground**](https://molecular-motion.alvaroesteban.dev/app/#/playground/example/parp1-ssb-repair/parylation) · [Gallery](https://molecular-motion.alvaroesteban.dev/examples/) · [Install](#install) · [Docs](#documentation)

<a href="https://molecular-motion.alvaroesteban.dev/examples/dna-repair/"><img src="docs/assets/molecular-motion.gif" width="960" alt="Four steps of DNA repair. As the corresponding YAML is highlighted, PARP1 binds a break in DNA, a PAR chain grows and XRCC1 arrives."></a>

[![CI](https://github.com/alvaroestebanperez/molecular-motion/actions/workflows/ci.yml/badge.svg)](https://github.com/alvaroestebanperez/molecular-motion/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/%40molecular-motion%2Fcore?label=npm&color=cb3837)](https://www.npmjs.com/package/@molecular-motion/core)
[![License: MIT](https://img.shields.io/badge/license-MIT-22d3ee.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6.svg)](https://www.typescriptlang.org/)

</div>

Molecular Motion is an open-source TypeScript library for creating interactive and animated molecular biology visualizations with SVG. You write who binds, cuts or modifies whom. It works out the state at every step, lays out the figure and animates the changes.

- **Deterministic compiler.** Strict TypeScript, with no third-party runtime code in the compiler or the SVG renderer. Only the optional YAML entry point loads a parser. Every step is an immutable snapshot, so seeking is O(1).
- **Automatic layout without a DOM.** Proteins, DNA, RNA, membranes and labels place themselves. The same code draws SVG in Node.js and in the browser.
- **Sharing without a backend.** An edited figure travels compressed in the URL fragment. Nothing is uploaded.
- **GIF and MP4 export in the browser.** The web app renders locally and encodes video with WebCodecs.
- **2D and 3D.** Switch the viewer from SVG to a three.js scene drawn from the same document.

**Try it in 20 seconds:** open [this DNA repair step](https://molecular-motion.alvaroesteban.dev/app/#/playground/example/parp1-ssb-repair/parylation), change `length: 12` to `length: 5` and watch the pink chain get shorter.

## A mechanism in YAML

These are the four steps in the animation above. Paste them into the [playground](https://molecular-motion.alvaroesteban.dev/app/#/playground) or save them as `mechanism.yaml` for the examples below.

```yaml
schemaVersion: 7
mechanism: { id: parp1-ssb-repair, name: PARP1-mediated SSB repair }
compartments: [nucleus]

actors:
  - id: dna
    type: dna
    compartment: nucleus
    nucleic: { length: 60 }   # base pairs
    sites:
      - { id: lesion, type: single-strand-break, at: 30, strand: top }
  - { id: parp1, type: protein, label: PARP1, compartment: nucleus, initial: { activity: inactive } }
  - { id: xrcc1, type: protein, label: XRCC1, compartment: nucleus }

steps:
  - id: damage
    title: Single-strand break
    actions:
      - { type: cleave, target: dna.lesion }
  - id: recognition
    title: PARP1 detects the break
    actions:                  # a list runs in sequence
      - { type: bind, actor: parp1, target: dna.lesion }
      - { type: activate, actor: parp1, by: dna }
  - id: parylation
    title: PAR synthesis
    actions:
      - { type: parylate, actor: parp1, length: 9 }
  - id: recruitment
    title: XRCC1 recruitment
    actions:
      - { type: recruit, actor: xrcc1, target: parp1 }
```

The compiler checks the order of events as well as the syntax. It rejects sequences such as ligating a site that has no break, and names the path of the action to fix.

## Install

The packages are ES modules for Node.js 20+ and modern browsers. The React player needs React 18+.

### Any HTML page

One script adds a `<molecular-motion>` tag to a wiki, a static site or plain HTML. It needs no framework and no iframe:

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@molecular-motion/element/dist/molecular-motion.js"></script>

<molecular-motion src="/mechanism.yaml" step="recognition"></molecular-motion>
```

The YAML can also go inside the tag. The [embedding guide](docs/wiki/Embed-Web-Component.md) covers Astro, Docusaurus, Hugo, MkDocs and MediaWiki, and how to use it now: the package is not on npm yet, so the address above works after the next release.

### React player

```sh
npm install @molecular-motion/core @molecular-motion/react
```

```tsx
import { parseMechanism } from '@molecular-motion/core/yaml';
import { MolecularMechanism } from '@molecular-motion/react';
import source from './mechanism.yaml?raw'; // Vite

const mechanism = parseMechanism(source);

export function RepairFigure() {
  return <MolecularMechanism definition={mechanism} initialStep="damage" controls />;
}
```

The player supports the keyboard, light and dark themes and `prefers-reduced-motion`. You can also [compose your own](docs/wiki/Developer-Guide.md#compose-your-own-player) from its timeline, stage and controls.

### SVG in Node.js

```sh
npm install @molecular-motion/core @molecular-motion/svg
```

```js
import { readFileSync, writeFileSync } from 'node:fs';
import { compileMechanism } from '@molecular-motion/core';
import { parseMechanism } from '@molecular-motion/core/yaml';
import { buildSvgScene, exportSvg } from '@molecular-motion/svg';

const mechanism = compileMechanism(parseMechanism(readFileSync('mechanism.yaml', 'utf8')));
writeFileSync('figure.svg', exportSvg(buildSvgScene(mechanism.at('recruitment'))));
```

### No install

Choose **Share → Embed** in the [viewer](https://molecular-motion.alvaroesteban.dev/app/) to copy an iframe for any page:

```html
<iframe
  title="Gene expression and splicing"
  src="https://molecular-motion.alvaroesteban.dev/embed/#/gene-expression/elongation"
  width="100%" height="500" loading="lazy" style="border: 0"
></iframe>
```

See the [embed options](docs/wiki/Export-and-Share.md#embed-options) for themes, autoplay and controls.

## Examples

Every example can be played, edited, shared and embedded. Browse them all in the [gallery](https://molecular-motion.alvaroesteban.dev/examples/).

| Mechanism | What to watch | Source |
| --- | --- | --- |
| [DNA repair](https://molecular-motion.alvaroesteban.dev/examples/dna-repair/) | PARP1 finds a DNA break and calls in the repair proteins. | [YAML](examples/parp1-ssb-repair.yaml) |
| [CRISPR-Cas9](https://molecular-motion.alvaroesteban.dev/examples/crispr-cas9/) | A guide RNA opens the DNA and Cas9 cuts both strands. | [YAML](examples/crispr-cas9.yaml) |
| [Gene expression](https://molecular-motion.alvaroesteban.dev/examples/gene-expression/) | RNA grows, leaves its template and loses an intron. | [YAML](examples/gene-expression.yaml) |
| [EGFR signalling](https://molecular-motion.alvaroesteban.dev/examples/membrane-receptor/) | Two receptors bind their ligands and form a dimer. | [YAML](examples/egfr-dimerization.yaml) |
| [Homologous recombination](https://molecular-motion.alvaroesteban.dev/examples/protein-dna-interaction/) | Proteins coat DNA and a strand invades another duplex. | [YAML](examples/homologous-recombination.yaml) |
| [cGAS–STING](https://molecular-motion.alvaroesteban.dev/examples/cell-signaling/) | A signal travels from the cytoplasm to the nucleus. | [YAML](examples/cgas-sting.yaml) |
| [p53–MDM2](https://molecular-motion.alvaroesteban.dev/examples/p53-mdm2-feedback/) | A negative feedback loop turns. | [YAML](examples/p53-mdm2-feedback.yaml) |
| [Double Holliday junction](https://molecular-motion.alvaroesteban.dev/examples/double-holliday-junction/) | Strands change partners in a crossover. | [YAML](examples/double-holliday-junction.yaml) |

The figures are explanatory models. Positions, sizes and playback times are schematic.

## Share and export

| You want | Where |
| --- | --- |
| An editable link to one step | **Share → Copy link** in the viewer or playground |
| A looping GIF or a silent video (MP4, or WebM without H.264) | **GIF / Video** in the viewer or playground |
| A still for a paper or slide | **SVG** or **PNG** in the viewer, or `exportSvg` and `exportPng` in code |

Anyone with an edited link can read its YAML, including comments, so remove private notes first. The [export guide](docs/wiki/Export-and-Share.md) covers formats, sizes and limits.

## How it works

```text
YAML / JSON
    │  parse and validate
    ▼
immutable snapshot per step      @molecular-motion/core
    │  automatic layout
    ▼
framework-neutral scene          @molecular-motion/svg ──► SVG string
    ├──► React player            @molecular-motion/react
    ├──► <molecular-motion> tag  @molecular-motion/element
    └──► three.js figure         @molecular-motion/three
```

| Package | What it does | npm |
| --- | --- | --- |
| [`@molecular-motion/core`](packages/core/README.md) | Schema, validation, compiler and snapshots | [Published](https://www.npmjs.com/package/@molecular-motion/core) |
| [`@molecular-motion/svg`](packages/svg/README.md) | Layout, scene graph and accessible SVG | [Published](https://www.npmjs.com/package/@molecular-motion/svg) |
| [`@molecular-motion/react`](packages/react/README.md) | Interactive player and its building blocks | [Published](https://www.npmjs.com/package/@molecular-motion/react) |
| [`@molecular-motion/element`](packages/element/README.md) | The player as a Web Component, for any page | Not yet. [Build it from the repository](docs/wiki/Embed-Web-Component.md) |
| [`@molecular-motion/three`](packages/three/README.md) | Optional 3D renderer. Needs WebGL 2 | Not yet. Try it in the [viewer](https://molecular-motion.alvaroesteban.dev/app/#/mechanisms/parp1-ssb-repair) |

## Documentation

- **Start here:** [your first animation in five minutes](docs/wiki/Getting-Started.md), then [write a mechanism from scratch](docs/wiki/YAML-Guide.md).
- **Build:** [developer guide](docs/wiki/Developer-Guide.md), [embedding guide](docs/wiki/Embed-Web-Component.md), [language](docs/language.md) and [action reference](docs/actions.md).
- **Teach:** [three classroom exercises](docs/wiki/Biological-Tutorials.md) and the [visual language](docs/wiki/Visual-Language.md).
- **Go deeper:** [RFCs](docs/rfcs/), [ADRs](docs/adr/), [protein appearances](docs/protein-appearances.md), [modification profiles](docs/modification-visual-profiles.md) and [membranes](docs/membrane-scenes.md).
- **Get unstuck:** [FAQ](docs/wiki/FAQ.md) or the [wiki](https://github.com/alvaroestebanperez/molecular-motion/wiki).

## Roadmap

- [ ] Publish `@molecular-motion/element` and `@molecular-motion/three` on npm
- [ ] Autocomplete and validation for the YAML in code editors, and a visual editor
- [ ] Camera actions and annotations anchored to the scene
- [ ] Plugin APIs for themes, renderers and actions
- [ ] Clearer strand exchange: pairing loops and a colour per molecule of origin
- [ ] A stable `1.0` schema

The schema may change before 1.0. Documents from versions 1 to 6 are migrated automatically. See the [full roadmap](docs/roadmap.md) for details and finished work.

## Contributing

Know a mechanism that is hard to explain in a static figure? [Propose it](https://github.com/alvaroestebanperez/molecular-motion/issues/new?template=mechanism.yml), or [add it as one YAML file](CONTRIBUTING.md#contribute-a-mechanism). Scientific corrections with a source are just as welcome.

```sh
git clone https://github.com/alvaroestebanperez/molecular-motion.git
cd molecular-motion
npm ci
npm run dev
```

Run `npm run check` before opening a pull request. [CONTRIBUTING.md](CONTRIBUTING.md) has the details.

If Molecular Motion is useful to you, a star helps other people find it.

[MIT](LICENSE) · [Changelog](CHANGELOG.md)
