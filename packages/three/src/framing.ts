import { actorChainGeometry, type SvgScene } from '@molecular-motion/svg';

/** The part of the canvas a figure shows, in canvas pixels. */
export interface View { x0: number; y0: number; x1: number; y1: number }

/** Room left around a body for its label and arrow. */
const ROOM = { x: 40, y: 50 };
/** Compartment names stand at the left edge, so there bodies keep further from it. The view may pass the canvas edge for it. */
const AREA_ROOM = 125;

/** Close in on what this step shows. Uses `scene.focusBox` when present (RFC 0010, ADR 0006); otherwise bounds keep the zoom gentle. */
export function frameScene(scene: SvgScene): View {
  if (scene.focusBox) {
    const { x, y, width, height } = scene.focusBox;
    return { x0: x, y0: y, x1: x + width, y1: y + height };
  }
  const left = scene.membranes.length || scene.regions.length ? AREA_ROOM : ROOM.x;
  const boxes = [
    ...scene.actors.filter(actor => !actor.ghost).flatMap(actor => [
      [actor.x - actor.radius - left, actor.y - actor.radius - ROOM.y, actor.x + actor.radius + ROOM.x, actor.y + actor.radius + ROOM.y],
      ...(actor.chain ? actorChainGeometry(actor).beads.map(bead => [actor.x + bead.x - 8, actor.y + bead.y - 34, actor.x + bead.x + 8, actor.y + bead.y + 8]) : []),
    ]),
    ...scene.lesions.map(lesion => [lesion.x - 220, lesion.y - 50, lesion.x + 220, lesion.y + 110]),
  ];
  const x = boxes.length ? boxes.reduce((sum, box) => sum + (box[0]! + box[2]!) / 2, 0) / boxes.length : scene.width / 2;
  boxes.push(...scene.nucleicAcids.map(acid => [x - 120, acid.y - 58, x + 120, acid.y + 58]), ...scene.membranes.map(membrane => [x - 120, membrane.y - 70, x + 120, membrane.y + 70]));
  if (!boxes.length) return { x0: 0, y0: 0, x1: scene.width, y1: scene.height };
  const span = (from: number, to: number, least: number, limit: number, before = 0) => {
    const size = Math.min(limit + before, Math.max(least, to - from)); const start = Math.max(-before, Math.min(limit - size, (from + to) / 2 - size / 2));
    return [start, start + size] as const;
  };
  const [x0, x1] = span(Math.min(...boxes.map(box => box[0]!)), Math.max(...boxes.map(box => box[2]!)), 560, scene.width, left - ROOM.x);
  const [y0, y1] = span(Math.min(...boxes.map(box => box[1]!)), Math.max(...boxes.map(box => box[3]!)), 270, scene.height);
  return { x0, y0, x1, y1 };
}
