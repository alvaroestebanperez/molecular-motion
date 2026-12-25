# Frequently asked questions

## Why did the preview disappear?

Read the first validation message. If it names `steps[1]`, inspect the second step. Check spaces before list items, the spelling of actor IDs and the site after the dot in a target such as `dna.docking`. Undo the last edit and try one change at a time. See [what the compiler refuses](../language.md#what-the-compiler-refuses).

## Why is my protein missing?

Declaring an actor makes it available. Most proteins start hidden. Use a `show` action, bind the actor, or set `initial: { visible: true }` on it. [Inspect the two-step example](YAML-Guide.md).

## Can I recover my edits after closing the tab?

The editor keeps drafts in memory while you navigate within the app. Copy the YAML to a file before reloading or closing the tab. A previously copied share link reopens the version you shared.

## Does sharing upload my draft?

The app encodes edited documents in the part of the URL after `#`. Anyone who receives the link can read the entire source. Remove private notes before sharing, including comments.

## Why does my link fail to open?

Copy the entire link, including the fragment after `#`. If a chat tool shortened it or the document exceeds the [sharing limits](Export-and-Share.md#sharing-limits), send the YAML as a file. The recipient can paste it into the [playground](https://molecular-motion.alvaroesteban.dev/app/#/playground).

## Why is video unavailable?

Open the app over HTTPS or on localhost. The browser needs a supported video encoder. If neither MP4 nor WebM is available, choose **Animated GIF**. For a single still, use **SVG** or **PNG** in the viewer.

## Why does my embedded figure start paused?

Enable **Autoplay** in the embed dialog. The player also respects a reader's reduced-motion preference. Keep controls visible for manual playback.

## Can I infer reaction rates from the animation?

No. Playback speed is a presentation setting. The author chooses the sequence and the level of detail. Use the scientific references on the figure page to check the interpretation.

[Report a problem or suggest a correction](Contributing.md)
