# @molecular-motion/three

three.js renderer of [Molecular Motion](https://molecular-motion.alvaroesteban.dev/), an open-source TypeScript library for creating interactive and animated molecular biology visualizations. It draws the same scenes as `@molecular-motion/svg` in depth: proteins as molecular surfaces, nucleic acids as a right-handed double helix, membranes as lipid bilayers, and labels that find their own place.

```bash
npm install @molecular-motion/core @molecular-motion/svg @molecular-motion/three three
```

three.js 0.162 or newer is a peer dependency.

```ts
import { compileMechanism } from '@molecular-motion/core';
import { parseMechanism } from '@molecular-motion/core/yaml';
import { buildSvgScene, exportSvg, mechanismReservation } from '@molecular-motion/svg';
import { isWebGLAvailable, ThreeStage } from '@molecular-motion/three';

const mechanism = compileMechanism(parseMechanism(yamlSource));
const reservation = mechanismReservation(mechanism);
const scene = step => buildSvgScene(mechanism.at(step), { reservation });

const container = document.querySelector('#figure');
if (isWebGLAvailable()) {
  const stage = new ThreeStage(container);
  stage.show(scene(0));
  nextButton.onclick = () => stage.show(scene(1)); // moves there
} else {
  container.innerHTML = exportSvg(scene(0), { theme: 'light' });
}
```

The figure fills its container; without a height of its own it is 16:9. Readers turn it by dragging sideways.

| | |
| --- | --- |
| `new ThreeStage(container, { theme, drift, zoom, onSelectActor })` | `theme` is `'auto'` (default), `'light'` or `'dark'`. `drift: false` stops the idle movement, and then the figure is only redrawn when something changes: use it for pages with several figures. `zoom: true` enables bounded wheel/pinch zoom (off by default). `onSelectActor` is called when the reader clicks an actor (or empty space, with `null`). |
| `show(scene, { animate })` | Draws a scene, moving there from the one on show unless `animate` is `false`. |
| `selectActor(actorId)` | Highlights an actor and its label, or clears the selection with `null`. |
| `resetView()` | Back to the front view. |
| `setTheme(theme)` | `'auto'` follows `[data-theme]` or `.mm-theme-dark` on an ancestor, else the OS preference. |
| `toDataURL(type?, quality?)` | Renders the current frame and encodes the WebGL canvas as a data URL (defaults to `'image/png'`). |
| `capturePng()` | Renders the current frame and resolves to a PNG `Blob` of the WebGL canvas. |
| `dispose()` | Removes the figure and frees its GPU memory. |

In React, create the stage in an effect and dispose of it on the way out:

```tsx
const host = useRef<HTMLDivElement>(null);
const stage = useRef<ThreeStage | null>(null);
useEffect(() => { stage.current = new ThreeStage(host.current!); return () => stage.current?.dispose(); }, []);
useEffect(() => { stage.current?.show(scene); }, [scene]);
return <div ref={host} />;
```

## What it does not do

- Shapes are schematic, like the SVG silhouettes they come from. They are not PDB structures, and depth carries no meaning.
- There are no playback controls. For a player use [`@molecular-motion/react`](https://www.npmjs.com/package/@molecular-motion/react) or [`@molecular-motion/element`](https://www.npmjs.com/package/@molecular-motion/element).
- `capturePng()` and `toDataURL()` capture the WebGL canvas without the HTML label overlay; for standalone labelled figures and thumbnails, use `exportSvg` and `exportPng` of [`@molecular-motion/svg`](https://www.npmjs.com/package/@molecular-motion/svg).

The figure is one image to assistive technology, described by the same text as the SVG. `prefers-reduced-motion` turns off the transitions and the idle movement. The package loads without a DOM, so it can be imported in server-rendered code; create the stage in the browser.

See the [repository](https://github.com/alvaroestebanperez/molecular-motion) for the language, the examples and the design documents. MIT licensed.
