# Add a figure to a project

Use an [iframe](Export-and-Share.md) if you only need a player. Use the packages below to react to selections, control playback or generate a static file at build time.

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

Render `<BindingFigure />` in your app. It opens on the bound protein. Choose **Previous step** and look for `free` in the developer console. To build a custom timeline, see the [composable player example](../../README.md#react).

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

## Where to look next

- [Core API](../../packages/core/README.md) for parsing, validation and snapshots.
- [SVG API](../../packages/svg/README.md) for layout, colours and export.
- [React API](../../packages/react/README.md) for controls, actor selection and callbacks.
- [Document schema](../../packages/core/schema.json) for editor tooling.
