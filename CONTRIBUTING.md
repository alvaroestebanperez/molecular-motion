# Contributing to Molecular Motion

Thank you for helping make molecular mechanisms easier to communicate, inspect, and reuse.

## Before opening an issue

- Search existing issues and discussions.
- For scientific corrections, include a primary source or review supporting the change.
- For new actions or actor types, describe the biological concept independently of its visual treatment.

## Contribute a mechanism

Have an idea? [Submit a mechanism](https://github.com/alvaroestebanperez/molecular-motion/issues/new?template=mechanism.yml) with the key steps and a scientific source. You can include a [playground](https://molecular-motion.alvaroesteban.dev/app/#/playground) link. Issues and contributions are public, so remove private notes, including YAML comments.

To contribute a working example, open a pull request adding **one file** at `examples/<mechanism-id>.yaml`. Start from [an existing example](examples/gene-expression.yaml). Put these three comments before the YAML document, replacing the values with yours.

```yaml
# @author Your public name or handle
# @category Gene expression
# @poster elongation
```

- Match `mechanism.id` to the filename without `.yaml`. Use lowercase letters, digits and hyphens. The ID `share` is reserved.
- Reuse a category where possible. Current categories include DNA repair, Cell signalling, Gene editing, Gene expression and Protein regulation.
- Choose an existing step ID for the preview. Use letters, digits, underscores and hyphens in step IDs.
- Give the mechanism a descriptive name. Include at least one source in the top-level `references` list with a `pmid`, `doi`, `reactome` or `url`. Note any simplifications in the description.

The site builds the [gallery](https://molecular-motion.alvaroesteban.dev/examples/), preview, individual page and viewer entry from the same file. Check the figure locally at `/examples/` with `npm run dev`. Run `npm test -- apps/demo/test/gallery.test.ts` for focused checks. CI runs `npm run check` on each pull request, including rendering every step. Maintainers review the biology and sources before merging.

## Local development

Requirements: Node.js 20 or newer and npm 10 or newer.

```bash
git clone https://github.com/alvaroestebanperez/molecular-motion.git
cd molecular-motion
npm install
npm run dev
```

While working, these two take about a second:

```bash
npm run lint
npm run typecheck:fast
```

Both use [Bun](https://bun.com/docs/lint), which `npm install` adds as a development dependency. The packages, the tests and `npm run typecheck` still run on Node.js and `tsc`.

Run the complete validation suite before submitting a pull request:

```bash
npm run check
```

## Improve the wiki

Edit [the English guides](docs/wiki/Home.md) in `docs/wiki/` and open a pull request. Link to other pages with relative Markdown paths such as `[Getting started](Getting-Started.md)`. Link back to technical references such as `../language.md` instead of maintaining another copy. Add new guides to both `Home.md` and `_Sidebar.md`.

Run `node scripts/wiki.mjs` to validate local destinations, or pass an empty temporary directory as the argument to preview the published files. Run `npm test -- scripts/wiki.test.mjs` to check navigation, examples and publication safeguards.

### Publishing the wiki

The [Publish wiki workflow](.github/workflows/wiki.yml) runs on changes to the guides or publisher on `main`. It uses the repository's built-in token and pushes a regular commit only when output changes. To retry, run **Publish wiki** on `main` from Actions.

GitHub requires an initial page before a wiki can be cloned. For a fresh repository, enable Wikis, create **Home** in the GitHub Wiki tab with this exact Markdown and save it once.

```markdown
Welcome to the Molecular Motion wiki! [Explore the gallery](https://molecular-motion.alvaroesteban.dev/examples/).
```

The publisher checks the previous contents before writing. If someone edits a managed page directly, preserve the change in a source PR, then restore the last generated version in the wiki history and rerun the workflow. Unrelated pages are left alone. When renaming a page, keep the old name as a short link to the new one so published links still work.

## Project principles

1. Definitions express molecular biology; renderers decide how it looks.
2. The core package remains framework- and DOM-independent.
3. Stepping backward and forward must be deterministic.
4. Accessibility and reduced-motion behavior are part of every feature.
5. The schema evolves through explicit, documented versions.

## Pull requests

- Keep changes focused and add tests for new behavior.
- Update the TypeScript types, README, and demo together when the public language changes. `packages/core/schema.json` and `docs/actions.md` are generated from the action registry: run `npm run schema` and `npm run reference` after changing an action, and the test suite fails if either is out of date. `docs/language.md` is written by hand; the complete documents it shows are compiled by the tests.
- Describe a user-visible change in `CHANGELOG.md`, under the next version.
- Use clear commit messages; Conventional Commits are welcome but not required.

## Releasing

The five packages share one version and are published together, by the `Release` workflow, when a version tag is pushed. Nobody publishes a release by hand.

Publishing is authenticated by [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers): npm trusts `.github/workflows/release.yml` of this repository, and the workflow proves who it is with a short-lived OIDC token. There is no npm token in the repository or in its secrets, and none should be added.

### A release

1. Set the same version in every directory of `packages/`, update their internal dependency ranges and refresh `package-lock.json`. Move the entries of `CHANGELOG.md` under that version. Prepare the GitHub release notes in `docs/releases/v<version>.md`, distinguishing package changes from web app features.
2. Run `npm run check`, then `npm run build && npm run check:pack`. The second packs the five packages, installs the tarballs into an empty project and renders from there.
3. Merge to `main`.
4. Verify the merged commit on `main` and tag it with the version. Pushing this tag starts npm publication.

   ```bash
   git switch main && git pull --ff-only
   git log -1 --oneline
   # After checking that this is the intended release commit
   tag="v$(node -p "require('./packages/core/package.json').version")"
   git tag "$tag"
   git push origin "refs/tags/$tag"
   ```

5. The workflow checks that the tag is the version of all five packages and a commit of `main`, runs both checks again, and publishes `core`, then `svg`, then `react`, then `element`, then `three`. If any check fails, nothing is published. npm attaches provenance on its own.
6. Wait for the Release workflow to succeed. Confirm the five versions on npm, then publish the GitHub release draft for that existing tag. Check the notes, download links and any attached media before announcing it.

A run that fails after publishing some of the packages can be started again: a version already on the registry is skipped.

### One-time setup, before 0.1.0

npm only lets a trusted publisher be configured on a package that already exists, so each name is created once by hand with an empty placeholder. Version `0.0.0` is that placeholder: it has no code and is not a release of Molecular Motion. The first release is `0.1.0`, published by the workflow.

`@molecular-motion/element` and `@molecular-motion/three` came later and still need the first two steps below, before the first release that includes them. Without them the workflow stops at the first of the two it cannot publish; once they are done, run it again.

1. **Create the placeholders.** From a directory outside the repository, publish a `0.0.0` of `@molecular-motion/core`, `@molecular-motion/svg`, `@molecular-motion/react`, `@molecular-motion/element` and `@molecular-motion/three` that holds only a `package.json` and a README, with `npm login` and your own two-factor code. No token.
2. **Add the trusted publisher to each package.** On npmjs.com, in the settings of each package, under *Trusted Publisher*, choose GitHub Actions and enter:

   | Field | Value |
   |---|---|
   | Organization or user | `alvaroestebanperez` |
   | Repository | `molecular-motion` |
   | Workflow filename | `release.yml` |
   | Environment name | *(empty)* |

   The filename is the name only, without a path. The workflow uses no GitHub environment. Under *Allowed actions*, enable **Allow `npm publish`** (npm defaults new trusted publishers to staged publishing only).
3. **Close the other ways in.** In the *Publishing access* settings of each package, select *Require two-factor authentication and disallow tokens*.
4. **Merge the pull request that adds the workflow**, then release `0.1.0` as above.

Once `0.1.0` is on the registry, mark the placeholders so nobody installs them:

```bash
npm deprecate @molecular-motion/core@0.0.0  "Bootstrap placeholder only; use >=0.1.0."
npm deprecate @molecular-motion/svg@0.0.0   "Bootstrap placeholder only; use >=0.1.0."
npm deprecate @molecular-motion/react@0.0.0 "Bootstrap placeholder only; use >=0.1.0."
npm deprecate @molecular-motion/three@0.0.0 "Bootstrap placeholder only; use a later version."
```

They are deprecated, not unpublished.

### If the workflow file is renamed

npm identifies the publisher by repository and workflow filename. Renaming `release.yml` breaks publishing until the trusted publisher of each package is updated to the new name.
