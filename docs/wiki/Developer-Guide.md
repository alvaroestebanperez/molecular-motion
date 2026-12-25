# Add a figure to a project

Use an [iframe](Export-and-Share.md) or the [`<molecular-motion>` tag](Embed-Web-Component.md) if you only need a player. Use the packages below to react to selections, control playback or generate a static file at build time.

Both examples use `binding.yaml` from the [YAML guide](YAML-Guide.md). Save the first complete code block to that file. The optional third step works too.

## A React component

In a Vite project with React 18 or later, install the player and parser.

```sh
npm install @molecular-motion/core @molecular-motion/react
```

Save this as `BindingFigure.tsx` next to `binding.yaml`. Vite's `?raw` import reads the file as text.

```tsx
import { parseMechanism } from '@molecular-motion/core/yaml'
import { MolecularMechanism } from '@molecular-motion/react'
import source from './binding.yaml?raw'

const definition = parseMechanism(source)

export function BindingFigure() {
  return (
    <MolecularMechanism
      definition={definition}
      initialStep="bound"
      controls
      onStepChange={snapshot => console.log(snapshot.step.id)}
    />
  )
}
```

Render `<BindingFigure />` in your app. It opens on the bound protein. Choose **Previous step** and look for `free` in the developer console. Pass `onActorSelect={actorId => …}` to react when a reader selects an actor. To build a custom timeline, [compose your own player](#compose-your-own-player).

## A standalone SVG with Node.js

Use Node.js 20 or later. In the directory containing `binding.yaml`, run the install command and save the script as `figure.mjs`.

```sh
npm install @molecular-motion/core @molecular-motion/svg
```

```js
import { readFileSync, writeFileSync } from 'node:fs'
import { compileMechanism } from '@molecular-motion/core'
import { parseMechanism } from '@molecular-motion/core/yaml'
import { buildSvgScene, exportSvg } from '@molecular-motion/svg'

const source = readFileSync('binding.yaml', 'utf8')
const mechanism = compileMechanism(parseMechanism(source))
const scene = buildSvgScene(mechanism.at('bound'))
writeFileSync('bound.svg', exportSvg(scene, { theme: 'light' }))
```

Run `node figure.mjs`, then open `bound.svg` in a browser. Change the step ID to `free` to draw the preceding state. Compile once when exporting several frames from the same document.

## Compose your own player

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

### Without React

`@molecular-motion/svg/dom` has what the React player and the `<molecular-motion>` tag share, for a player in another framework. `createFigure` keeps a live figure in an element and moves it from one scene to the next:

```ts
import { buildSvgScene, renderSvg } from '@molecular-motion/svg';
import { createFigure } from '@molecular-motion/svg/dom';

const figure = createFigure(container, 'fig1');
const show = step => {
  const scene = buildSvgScene(mechanism.at(step));
  figure.draw(scene, renderSvg(scene, { idPrefix: 'fig1' }));
};
```

The page also needs `molecularMotionCss` and `membraneSceneCss`, which carry the transitions.

## Visual vocabulary

The same code-native SVG language is available independently of a complete mechanism:

```tsx
import { MolecularGlyph, VisualVocabulary } from '@molecular-motion/react';

<MolecularGlyph item="kinase" />
<MolecularGlyph item="parylation-branched" state="active" />
<VisualVocabulary categories={['dna-damage', 'modifications']} />
```

The built-in catalog covers common catalytic activities, non-catalytic proteins, cofactors, nucleic-acid structures, DNA lesions, PTMs, and compartments. Presentation profiles describe a protein glyph on three independent dimensions, `architecture` (global shape), `fold` and `disorder`, in the visual catalog ([appearance guide](../protein-appearances.md)). Inhibited proteins use a soft red contour halo; T-bars mark inhibition actions. Applications can also pass custom catalog entries. See [RFC 0003](../rfcs/0003-visual-vocabulary.md).

## Step metadata and references

Each step can carry a `summary`, a `description`, ordered `keyEvents`, and `references` to entries in a top-level `references` list. References are structured identifiers (`pmid`, `doi`, `reactome`, `url`) so they stay resolvable. See [RFC 0002](../rfcs/0002-step-references-and-viewer.md) and the [PARP1 example](../../examples/parp1-ssb-repair.yaml).

## JSON and compiled snapshots

JSON definitions can be passed directly. YAML is parsed once into the same typed definition:

```ts
import { compileMechanism } from '@molecular-motion/core';
import { parseMechanism } from '@molecular-motion/core/yaml';

const mechanism = compileMechanism(parseMechanism(yaml));
const state = mechanism.at('recruitment');
```

During compilation, actions are applied once in step order and an immutable snapshot is stored at each step boundary. Seeking retrieves the precomputed snapshot in O(1), and the renderer derives the scene from that state. This makes navigation deterministic and keeps scientific state independent from transient animation state.

## Export SVG and PNG from code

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

## Draw in 3D

[`@molecular-motion/three`](../../packages/three/README.md) draws the same scenes with three.js. It is not on npm yet. To try it, choose **3D** in the [viewer](https://molecular-motion.alvaroesteban.dev/app/#/mechanisms/parp1-ssb-repair) or run this repository locally.

## Where to look next

- [Core API](../../packages/core/README.md) for parsing, validation and snapshots.
- [SVG API](../../packages/svg/README.md) for layout, colours and export.
- [React API](../../packages/react/README.md) for controls, actor selection and callbacks.
- [Web Component](../../packages/element/README.md) for its attributes, colours and entries.
- [three.js API](../../packages/three/README.md) for the optional 3D renderer.
- [Document schema](../../packages/core/schema.json) for editor tooling.
