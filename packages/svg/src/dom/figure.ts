import { geometryFrame, type GeometryFrame } from '../frame';
import { nucleicLayerMarkup } from '../render';
import type { SvgScene } from '../scene';
import { animateGeometry, motionTiming, NUCLEIC_LAYERS, type GeometryAnimation } from './animate';
import { patchSvg } from './patch';

export interface Figure {
  /** Show a scene, moving there from the one on show. `markup` is that scene, drawn by `renderSvg` with the figure's `idPrefix`. */
  draw(scene: SvgScene, markup: string): void;
  /** Stop a running transition where it is. The next `draw` starts from there. */
  stop(): void;
}

/**
 * A figure that lives in `container` and moves from one scene to the next (ADR 0001). Everything but
 * the nucleic layers is patched at once and moves by CSS; those layers are animated from what is shown
 * to the new step, and settled with a full patch when they arrive.
 */
export function createFigure(container: HTMLElement, idPrefix: string): Figure {
  let shown: { frame: GeometryFrame; size: string } | undefined;
  let running: GeometryAnimation | undefined;
  return {
    draw(scene, markup) {
      const target = geometryFrame(scene);
      const size = `${scene.width}×${scene.height}`;
      const origin = running?.frame() ?? shown?.frame;
      running?.cancel();
      running = undefined;
      const svg = container.firstElementChild;
      const timing = svg && origin && shown?.size === size ? motionTiming(svg) : undefined;
      const changes = origin && timing?.duration && JSON.stringify(nucleicLayerMarkup(origin, idPrefix)) !== JSON.stringify(nucleicLayerMarkup(target, idPrefix));
      if (!svg || !origin || !timing || !changes) {
        patchSvg(container, markup);
        shown = { frame: target, size };
        return;
      }
      patchSvg(container, markup, { keep: NUCLEIC_LAYERS });
      shown = { frame: origin, size };
      running = animateGeometry(svg, origin, target, idPrefix, timing, () => {
        running = undefined;
        shown = { frame: target, size };
        patchSvg(container, markup);
      });
    },
    stop() { running?.cancel(); },
  };
}

/** The selectable actor an event happened on, if any. */
export const actorAt = (target: EventTarget | null): string | null =>
  target instanceof Element ? target.closest<SVGGElement>('[data-actor][role=button]')?.dataset.actor ?? null : null;
