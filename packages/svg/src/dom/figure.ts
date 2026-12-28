import { geometryFrame, type GeometryFrame } from '../frame';
import { nucleicLayerMarkup } from '../render';
import type { SvgScene } from '../scene';
import {
  animateGeometry, animateViewBox, formatViewBox, motionTiming, NUCLEIC_LAYERS, parseViewBox, viewBoxEqual,
  type GeometryAnimation, type ViewBox, type ViewBoxAnimation,
} from './animate';
import { patchSvg } from './patch';
import { prefersReducedMotion } from './playback';

export interface Figure {
  /** Show a scene, moving there from the one on show. `markup` is that scene, drawn by `renderSvg` with the figure's `idPrefix`. */
  draw(scene: SvgScene, markup: string): void;
  /** Stop a running transition where it is. The next `draw` starts from there. */
  stop(): void;
}

const sceneViewBox = (scene: SvgScene, markup: string): ViewBox => {
  const fromMarkup = parseViewBox(markup.match(/viewBox="([^"]+)"/)?.[1]);
  if (fromMarkup) return fromMarkup;
  return scene.focusBox
    ? [scene.focusBox.x, scene.focusBox.y, scene.focusBox.width, scene.focusBox.height]
    : [0, 0, scene.width, scene.height];
};

/**
 * A figure that lives in `container` and moves from one scene to the next (ADR 0001, ADR 0006).
 * Everything but the nucleic layers (and any animated focus `viewBox`) is patched at once and moves
 * by CSS; nucleic layers and `viewBox` are interpolated smoothly from what is shown to the new step,
 * and settled cleanly when they arrive.
 */
export function createFigure(container: HTMLElement, idPrefix: string): Figure {
  let shown: { frame: GeometryFrame; size: string; viewBox: ViewBox } | undefined;
  let running: GeometryAnimation | undefined;
  let runningViewBox: ViewBoxAnimation | undefined;
  return {
    draw(scene, markup) {
      const target = geometryFrame(scene);
      const targetBox = sceneViewBox(scene, markup);
      const size = `${scene.width}×${scene.height}`;
      const origin = running?.frame() ?? shown?.frame;
      const originBox = runningViewBox?.box() ?? shown?.viewBox;
      running?.cancel();
      running = undefined;
      runningViewBox?.cancel();
      runningViewBox = undefined;
      const svg = container.firstElementChild;
      const timing = svg && origin && shown?.size === size && !prefersReducedMotion() ? motionTiming(svg) : undefined;
      const nucleicChanges = Boolean(origin && timing?.duration && JSON.stringify(nucleicLayerMarkup(origin, idPrefix)) !== JSON.stringify(nucleicLayerMarkup(target, idPrefix)));
      const viewBoxChanges = Boolean(originBox && timing?.duration && !viewBoxEqual(originBox, targetBox));
      if (!svg || !origin || !timing || (!nucleicChanges && !viewBoxChanges)) {
        patchSvg(container, markup);
        shown = { frame: target, size, viewBox: targetBox };
        return;
      }
      patchSvg(container, markup, {
        ...(nucleicChanges && { keep: NUCLEIC_LAYERS }),
        ...(viewBoxChanges && { preserveViewBox: true }),
      });
      shown = {
        frame: nucleicChanges ? origin : target,
        size,
        viewBox: viewBoxChanges ? originBox! : targetBox,
      };
      if (nucleicChanges) {
        running = animateGeometry(svg, origin, target, idPrefix, timing, () => {
          running = undefined;
          shown = { frame: target, size, viewBox: runningViewBox?.box() ?? targetBox };
          patchSvg(container, markup, { ...(runningViewBox && { preserveViewBox: true }) });
        });
      }
      if (viewBoxChanges) {
        runningViewBox = animateViewBox(svg, originBox!, targetBox, timing, () => {
          runningViewBox = undefined;
          svg.setAttribute('viewBox', formatViewBox(targetBox));
          shown = { frame: running?.frame() ?? target, size, viewBox: targetBox };
        });
      }
    },
    stop() {
      running?.cancel();
      runningViewBox?.cancel();
    },
  };
}

/** The selectable actor an event happened on, if any. */
export const actorAt = (target: EventTarget | null): string | null =>
  target instanceof Element ? target.closest<SVGGElement>('[data-actor][role=button]')?.dataset.actor ?? null : null;
