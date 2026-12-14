# Three exercises for teaching with a figure

Give students the starting link and ask them to predict the next frame before advancing. Each exercise takes a few steps. The links open editable copies, so students can test their explanations.

## DNA repair • When does the scaffold arrive?

[Start at PARP1 binding](https://molecular-motion.alvaroesteban.dev/app/#/playground/example/parp1-ssb-repair/binding) · [Figure and references](https://molecular-motion.alvaroesteban.dev/examples/dna-repair/#references)

![PARP1 on a DNA break with a branched pink chain.](https://molecular-motion.alvaroesteban.dev/examples/dna-repair/preview.svg)

1. Step through **PARP1 activation**, **PARylation** and **XRCC1 recruitment**.
2. Pause on the first frame with the pink chain. Is XRCC1 already bound?
3. Find the two actions in the YAML that account for these changes.

**Answer.** The figure draws the chain at step 7 with `parylate`. It recruits XRCC1 in the following step. Try the [chain-length experiment](Getting-Started.md) and explain which part of the drawing changes.

## Gene expression • Which piece disappears?

[Start at Splice sites](https://molecular-motion.alvaroesteban.dev/app/#/playground/example/gene-expression/splice-sites) · [Figure and references](https://molecular-motion.alvaroesteban.dev/examples/gene-expression/#references)

![The growing RNA transcript alongside its DNA template at an earlier step, elongation.](https://molecular-motion.alvaroesteban.dev/examples/gene-expression/preview.svg)

1. Locate `pre-mrna.intron` in the editor. Predict which part of the transcript will be missing after **Splicing**.
2. Advance one step. Go back to check whether the entire transcript or only a stretch of it disappeared.
3. Advance to the last frame. Which compartment contains the RNA now?

**Answer.** The example uses `excise-interval` to remove the intron. The remaining RNA closes across the gap. A separate `translocate` action moves it to the cytoplasm in the final step. [Inspect the complete source](../../examples/gene-expression.yaml).

## Receptor signalling • Who modifies whom?

[Start at Dimerization](https://molecular-motion.alvaroesteban.dev/app/#/playground/example/egfr-dimerization/dimer) · [Figure and references](https://molecular-motion.alvaroesteban.dev/examples/membrane-receptor/#references)

![Two receptors span a membrane. A phosphate marker appears on each intracellular tail.](https://molecular-motion.alvaroesteban.dev/examples/membrane-receptor/preview.svg)

1. Advance to **Trans-autophosphorylation**. Find the two `phosphorylate` actions.
2. Read the `actor` and `by` fields of each. Which copy receives each mark?
3. Step forward to **GRB2 recruitment** and find the target of the final `bind` action.

**Answer.** In this model, copy 1 receives a mark from copy 2 and vice versa. GRB2 binds the site `egfr#1.y1068`. The two copies have the same appearance, so their IDs are useful when following an individual event.

[Read the visual language guide](Visual-Language.md) · [Export a sequence for class](Export-and-Share.md)
