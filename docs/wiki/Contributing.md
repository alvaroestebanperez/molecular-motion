# Contribute to Molecular Motion

## Correct a figure

[Search existing issues](https://github.com/alvaroestebanperez/molecular-motion/issues) for the name of the mechanism. In a report, include the public figure link, the affected step, what the drawing shows and what you expected. Cite a source for the proposed correction. If the behaviour depends on a browser, include its name and version.

For a new mechanism, follow the [gallery submission guide](Community-Gallery.md). A proposal with a reference is enough to start a discussion.

## Improve a guide

The editable pages live in [docs/wiki](../../docs/wiki/). Open a pull request against the source page. Keep links between guides relative, run any examples you change and describe the result a reader should see. Changes merged into `main` are published by the [wiki workflow](../../.github/workflows/wiki.yml).

## Work on the code

Follow the [local setup](../../CONTRIBUTING.md#local-development), then run `npm run dev` to reproduce the problem. Add a test that covers the behaviour you are changing and run `npm run check` before submitting a pull request.

| If you are changing… | Inspect |
| --- | --- |
| The meaning of an action | [Core](../../packages/core/) and [action reference](../actions.md) |
| The placement or shape of an actor | [SVG renderer](../../packages/svg/) |
| Playback or keyboard interaction | [React player](../../packages/react/) |
| The website, playground or gallery | [Demo app](../../apps/demo/) |

For larger changes, review the [language proposals](../rfcs/) and [architecture decisions](../adr/). The [contribution guide](../../CONTRIBUTING.md) explains how to update generated documentation and tests.
