/**
 * The browser entry of the package: `@molecular-motion/svg/dom`. What a player needs on top of the
 * scene and its markup, whatever framework it is written in: it shows one step after another in a live
 * document. The main entry never loads it, so drawing a figure still needs no DOM.
 */
export { patchSvg } from './dom/patch';
export { actorAt, createFigure } from './dom/figure';
export type { Figure } from './dom/figure';
export { animateViewBox, formatViewBox, interpolateViewBox, parseViewBox } from './dom/animate';
export type { ViewBox, ViewBoxAnimation } from './dom/animate';
export { canvasFor, textScaleFor } from './dom/canvas';
export { firstAppearances, prefersReducedMotion, STEP_DURATION, stepIndexOf, stepTime, upcomingActors } from './dom/playback';
export { ICON_PATHS } from './dom/icons';
export { playerCss, UI_TOKENS } from './dom/styles';
