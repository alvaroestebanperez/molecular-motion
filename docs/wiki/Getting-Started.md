# Your first animation in five minutes

Make two versions of the same DNA repair figure. In one, a long pink chain grows on PARP1. In the other, you will shorten it by editing a single number.

## 1. Find the change

[Open step 7, PARylation, in the playground](https://molecular-motion.alvaroesteban.dev/app/#/playground/example/parp1-ssb-repair/parylation). The text is the editable description of the figure. The player shows what that description draws.

Choose **Previous step** once, then **Next step**. Look for a pink chain that appears between those two frames.

![A chain of pink beads extends from the protein sitting on the DNA.](https://molecular-motion.alvaroesteban.dev/examples/dna-repair/preview.svg)

## 2. Change one number

Find `type: parylate` in the editor. The lines below it identify the actor and the chain length.

```text
- type: parylate
  actor: parp1
  length: 12
  by: parp1
```

Replace **12** with **5**. Leave the spaces at the beginning of each line in place. The preview updates as you type. If you have moved away, choose step 7 again.

**Check your result.** The chain should be shorter. Move to step 8 to see XRCC1 arrive. Changing the chain length leaves the next event in the story intact.

## 3. Keep your version

Choose **Share → Link → Copy link**. Open the link in another tab and check that it starts at step 7 with `length: 5`. Open the [original](https://molecular-motion.alvaroesteban.dev/app/#/playground/example/parp1-ssb-repair/parylation) in a separate tab to compare the two figures.

Keep a copy of the editor text in a file ending in `.yaml` before closing the tab. Anyone with an edited link can read the entire document, including comments.

[Make a short clip](Export-and-Share.md) or [write a figure from scratch](YAML-Guide.md).
