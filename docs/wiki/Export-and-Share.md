# Export and share a figure

Choose the format based on what your reader needs to do.

| Reader's goal | Best starting point |
| --- | --- |
| Zoom into one frame or edit it in a drawing app | **SVG** in the viewer |
| Paste a still into a slide | **PNG** in the viewer |
| Watch a short loop | **GIF / Video → Animated GIF** |
| Play a clip with a fixed duration | **GIF / Video → MP4 video** or **WebM video** |
| Change a step | **Share → Link** in the viewer or playground |
| Play the figure inside a lesson | **Share → Embed** |

## Make an eight-second clip

1. Open [DNA repair in the viewer](https://molecular-motion.alvaroesteban.dev/app/#/mechanisms/parp1-ssb-repair) and choose **GIF / Video**.
2. Select **Animated GIF**. Set **From step** to **5. PARP1 binding** and **Through step** to **8. XRCC1 recruitment**.
3. Choose **2 s** under **Time per step**. Turn on **Include step titles** if the clip needs to stand alone.
4. Check the duration, then choose **Download GIF**. The four frames of the story take eight seconds per loop, including transitions.

For video, use the same range and choose the available video format. Video is silent. Rendering runs locally. [Troubleshoot video support](FAQ.md) if the option is disabled.

## Send the right link

**Share** on a gallery card copies the public page with the figure, credits and references. In the viewer or editor, **Share → Link → Copy link** opens an editable copy at the selected step.

An edited link contains the full YAML, including comments. Remove private notes first. Open the link in another tab to verify the starting step. Keep the source file alongside exported media so you can recreate the figure later.

## Put an interactive player on a website

Choose **Share → Embed**, set **Start at**, then choose **Preview** and **Copy code**. Paste the result in an HTML block. Here is a working example.

```html
<iframe
  title="Gene expression during elongation"
  src="https://molecular-motion.alvaroesteban.dev/embed/#/gene-expression/elongation"
  width="100%" height="500" loading="lazy"
  style="border: 0"
></iframe>
```

[Preview the player](https://molecular-motion.alvaroesteban.dev/embed/#/gene-expression/elongation). Leave the controls visible so readers can pause and replay. If your publishing tool strips iframes, use the preview link or add a still linked to the gallery page.

[Embed options](../../README.md#embed-a-figure) · [File sizes and frame rates](../../README.md#animated-gif-and-video)
