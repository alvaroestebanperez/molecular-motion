# Explore and publish a mechanism

[Open the community gallery](https://molecular-motion.alvaroesteban.dev/examples/). Choose **DNA repair** and search for **RAD51**. Copy the address bar to send someone the same filtered selection.

## Choose a starting point

- **Play** previews the sequence. Select the title to read the individual page and its references.
- **Edit** opens a copy of the example at the featured step. Try changing the step title.
- **Share** on the card links to the published page. To send your changes instead, use **Share** inside the editor.
- **Embed** gives you player HTML. **↓ YAML** downloads the original document.

## Propose a mechanism

[Submit a mechanism on GitHub](https://github.com/alvaroestebanperez/molecular-motion/issues/new?template=mechanism.yml). Describe what changes between the first and last frame, name the main actors and include a supporting paper or review. A draft playground link is optional. Only include information you want to make public.

## Contribute a working example

Start from [gene expression](../../examples/gene-expression.yaml). Before opening a pull request, check these points.

1. Give the new mechanism a unique ID and save the file as `examples/<id>.yaml`.
2. Fill in the three comments at the top. Choose your public credit, a category and the ID of a step that makes a clear preview.
3. Cite a source in the top-level `references` list. Describe simplifications so reviewers can compare the figure with the source.
4. Play every step. Check that the selected preview makes sense without its caption and that the labels fit on a small screen.

The [submission instructions](../../CONTRIBUTING.md#contribute-a-mechanism) include the metadata format and local checks. The site generates the gallery entry, figure page and download from that single file. Maintainers review the biology before publication.
