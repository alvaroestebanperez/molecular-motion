# @molecular-motion/element

Web Component of [Molecular Motion](https://molecular-motion.alvaroesteban.dev/), an open-source TypeScript library for creating interactive and animated molecular biology visualizations with SVG. The `<molecular-motion>` tag plays a mechanism written in YAML in any wiki, static site or HTML page, without React and without an iframe.

```html
<script type="module" src="https://cdn.jsdelivr.net/npm/@molecular-motion/element/dist/molecular-motion.js"></script>

<molecular-motion>
  <script type="text/yaml">
    schemaVersion: 7
    mechanism: { id: binding, name: A protein binds DNA }
    actors:
      - id: dna
        type: dna
        nucleic: { length: 40 }
        sites: [{ id: site, type: binding, at: 20 }]
      - { id: protein, type: protein, label: Protein }
    steps:
      - { id: free, title: Free protein, actions: [{ type: show, actor: protein }] }
      - { id: bound, title: Bound protein, actions: [{ type: bind, actor: protein, target: dna.site }] }
  </script>
</molecular-motion>
```

That one file carries everything, about 110 KB compressed. Pin a version in the URL (`element@x.y.z`) for a page that has to last.

The YAML can also be the text of the tag, or a file, which may be JSON:

```html
<molecular-motion src="/mechanisms/dna-repair.yaml" step="recognition"></molecular-motion>
```

A file on another domain needs CORS headers. In Markdown use `src`: many processors break up a `<script>` inside a tag. The [embedding guide](https://github.com/alvaroestebanperez/molecular-motion/blob/main/docs/wiki/Embed-Web-Component.md) has steps for Astro, Docusaurus, Hugo, MkDocs and MediaWiki.

## Attributes

| Attribute | |
| --- | --- |
| `src` | URL of a YAML or JSON file. It wins over inline YAML. |
| `step` | Step to start at: its id, or its index from 0. Set it later to move there. |
| `theme` | `auto` (default), `light` or `dark`. `auto` follows `data-theme="dark"` or `"light"`, or the class `mm-theme-dark`, on the page or any ancestor, else the OS preference. |
| `controls` | Shown by default. `controls="false"` hides them; the keyboard still works. |
| `autoplay` | Play on load, unless the reader prefers reduced motion. Keep the controls if you use it, so that everyone can pause. |
| `loop` | Start again after the last step. |
| `step-duration` | Minimum time on each step while playing, in ms. Default 2600. A step's own `duration` takes precedence. |
| `view` | `2d` (default) or `3d`. Keeps SVG by default so `three` is never downloaded unless requested. Falls back cleanly to SVG if WebGL 2 or `@molecular-motion/three` is unavailable. |

For `autoplay` and `loop`, `"false"` is the same as leaving them out. Changes to the attributes and to the inline YAML are followed.

## Colours and font

The figure lives in a shadow tree, so the styles of the page and of the figure do not mix. Custom properties set on the tag go through:

```css
molecular-motion {
  --mm-font: Georgia, serif;
  --mm-ui-accent: #d9480f;   /* buttons, current step, selection */
  --mm-ui-surface: #fffdf8;  /* player */
  --mm-ui-canvas: #fbf7ee;   /* behind the figure */
  --mm-dna: #0a8f5a;         /* the front strand */
}
```

| | |
| --- | --- |
| Player | `--mm-ui-surface`, `--mm-ui-canvas`, `--mm-ui-ink`, `--mm-ui-muted`, `--mm-ui-line`, `--mm-ui-accent`, `--mm-ui-accent-soft`, `--mm-ui-on-accent`, `--mm-ui-alert` |
| Figure | `--mm-ink`, `--mm-muted`, `--mm-surface`, `--mm-line`, `--mm-alert`, `--mm-dna`, `--mm-dna-back`, `--mm-dna-rung`, `--mm-dna-new`, `--mm-chain` |

A value set this way applies to both themes. The colour of each protein comes from its `color` in the YAML.

## Keyboard and screen readers

With the figure focused, <kbd>←</kbd> <kbd>→</kbd> change step, <kbd>Home</kbd> <kbd>End</kbd> go to the first and last, and <kbd>Space</kbd> plays or pauses. <kbd>Tab</kbd> reaches each actor and <kbd>Enter</kbd> shows its description. Steps the reader asks for are announced; steps that pass during playback are not. An invalid document or a file that cannot be loaded shows what is wrong in place of the figure.

## With a bundler

```bash
npm install @molecular-motion/element
```

| Import | |
| --- | --- |
| `@molecular-motion/element/define` | Registers the tag. The only entry with a side effect. |
| `@molecular-motion/element` | `defineMolecularMotionElement()`, `registerThreeRenderer()`, `hasThreeRenderer()`, and the class `MolecularMotionElement`. |
| `@molecular-motion/element/standalone` | The file for a CDN, everything included (without `three`). |

## Optional 3D view

The standalone CDN bundle stays lightweight and never bundles `three`. To enable the 3D view and show a **2D | 3D** switch in the player header, register `@molecular-motion/three` (lazily, so `three` is only fetched when 3D is active):

```ts
import '@molecular-motion/element/define';
import { registerThreeRenderer } from '@molecular-motion/element';

registerThreeRenderer(() => import('@molecular-motion/three'));
```

```html
<molecular-motion src="/mechanisms/dna-repair.yaml" view="3d"></molecular-motion>
```

When `view="3d"` is set in a bundler or import-map environment without calling `registerThreeRenderer()`, the element attempts a dynamic import of `@molecular-motion/three` and falls back to the SVG renderer if WebGL 2 or `@molecular-motion/three` is not available.

All of them can be imported in server-rendered code, where they do nothing; the figure is drawn in the browser. Until then inline YAML in a `<script>` is not visible. If you write it as text, hide it with `molecular-motion:not(:defined) { display: none }`.

A Content Security Policy has to allow inline styles (`style-src 'unsafe-inline'`), which the figure uses for positions and colours.

For a React app, [`@molecular-motion/react`](https://www.npmjs.com/package/@molecular-motion/react) has a player with more parts to compose.

See the [repository](https://github.com/alvaroestebanperez/molecular-motion) for the language, the examples and the design documents. MIT licensed; the file for a CDN includes [`yaml`](https://github.com/eemeli/yaml), ISC.
