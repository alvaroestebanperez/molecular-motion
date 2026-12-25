/**
 * The scene is laid out on a canvas that suits the room it has, so labels stay legible: the wide
 * default, a squarer one in a narrow container, and a smaller one still on a phone.
 */
const CANVASES = [
  { below: 420, width: 520, height: 600 },
  { below: 620, width: 640, height: 620 },
] as const;
const WIDE = { width: 960, height: 540 } as const;
export const canvasFor = (containerWidth: number) => CANVASES.find(canvas => containerWidth < canvas.below) ?? WIDE;
/** Text that is not boxed (polarity, lesion and chain callouts) is kept at about this many px on screen. */
const LEGIBLE = 10;
/** How much to enlarge that text for a canvas drawn at `containerWidth`: never smaller, never more than half as large again. */
export const textScaleFor = (containerWidth: number) => {
  if (!Number.isFinite(containerWidth)) return 1;
  const drawn = containerWidth / canvasFor(containerWidth).width;
  return Math.round(Math.min(1.5, Math.max(1, LEGIBLE / (11 * drawn))) * 100) / 100;
};
