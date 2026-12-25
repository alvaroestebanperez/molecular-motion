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

For video, use the same range and choose the available video format. Video is silent. You can cancel while the file is rendering. [Troubleshoot video support](FAQ.md) if the option is disabled.

### File sizes and frame rates

| Format | Output |
| --- | --- |
| Animated GIF | 800 × 450, looping, with transitions sampled at 10 fps |
| Video | 1280 × 720, 24 fps, silent MP4 (H.264) or WebM (VP9) |

The browser renders locally from the selected steps, in the light or dark theme. Each step takes the chosen time (1–4 seconds), including its transition, regardless of playback speed or YAML durations. Video needs WebCodecs on HTTPS or localhost. The app prefers MP4, offers WebM if H.264 is unavailable and keeps GIF available if neither video encoder is supported.

## Send the right link

**Share** on a gallery card copies the public page with the figure, credits and references. In the viewer or editor, **Share → Link → Copy link** opens an editable copy at the selected step.

An edited link contains the full YAML, including comments. Remove private notes first. Open the link in another tab to verify the starting step. Keep the source file alongside exported media so you can recreate the figure later.

### How sharing works

Unchanged examples link to the current example and step by ID. For edits, the browser compresses the full YAML and step number into the URL fragment (after `#`). The app never uploads the document. **Anyone with the link can read the YAML, including comments.**

Recipients can edit their own copy and share a new link. Navigating inside the app keeps each draft in memory until you reload or close the tab.

### Sharing limits

Custom links need browser support for gzip streams. They allow up to 64 KiB before compression and 16,384 encoded characters, 128 actor instances and 256 steps. Use literal colours and avoid YAML aliases. If a messaging app truncates a long link, send the YAML file instead.

## Put an interactive player on a website

This section uses an iframe, which works in any page that accepts one. If you can add a script to your site, the [`<molecular-motion>` tag](Embed-Web-Component.md) plays your own YAML files without one.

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

For a built-in example, use `#/mechanism-id/step-id` or omit the step ID to start at the beginning. Custom embeds use the same compressed, readable YAML as [shared links](#how-sharing-works). The **Edit** link opens an independent copy at the authored starting step. The host page needs no JavaScript dependencies.

### Embed options

Put display options before the fragment, as in `/embed/?theme=dark&autoplay=1#/gene-expression`.

| Option | Behaviour |
| --- | --- |
| `theme=light` or `theme=dark` | Force a theme. By default the player follows the preferred colour scheme. |
| `autoplay=1` | Start playback unless the reader prefers reduced motion. The default is paused. |
| `controls=0` | Hide the toolbar. With autoplay enabled, a play/pause button remains available. |

If your site restricts frames with a Content Security Policy, allow `https://molecular-motion.alvaroesteban.dev` in `frame-src`, or only its `/embed/` path.

To export SVG or PNG from code, see the [developer guide](Developer-Guide.md#export-svg-and-png-from-code).
