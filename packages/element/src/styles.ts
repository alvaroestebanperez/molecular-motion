import { membraneSceneCss, molecularMotionCss, THEME_TOKENS } from '@molecular-motion/svg';
import { playerCss, UI_TOKENS } from '@molecular-motion/svg/dom';

export type Theme = keyof typeof THEME_TOKENS;

/**
 * Every colour is declared on the host element, where a rule of the page (`molecular-motion { --mm-…: … }`)
 * wins over one of the shadow tree. So the page customises any token without `!important`.
 */
export const tokenCss = (theme: Theme) => `:host{color-scheme:${theme};${UI_TOKENS[theme]};${THEME_TOKENS[theme]}}`;

/** The renderer declares its tokens on the figure, out of the page's reach: here the figure takes the host's. */
const inherited = THEME_TOKENS.light.replace(/:[^;]+/g, ':inherit');

/** `all:initial` keeps out the text styles a page would pass down (its case, spacing, alignment). Custom properties still get in. */
export const elementCss = `:host{all:initial;display:block}:host([hidden]),[hidden]{display:none!important}
*{box-sizing:border-box}
${molecularMotionCss}${membraneSceneCss}
.mm-svg{${inherited}}
${playerCss}
.mm-player{font-size:14px;line-height:1.5}
.mm-player__bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;margin-bottom:4px}
.mm-player__bar .mm-player__eyebrow{margin:0}
.mm-view-switch{display:flex;align-items:center;gap:8px}
.mm-segmented{display:flex;gap:2px;padding:2px;border:1px solid var(--mm-ui-line);border-radius:9px;background:var(--mm-ui-surface)}
.mm-segmented button{padding:3px 9px;border:0;border-radius:6px;background:transparent;color:var(--mm-ui-muted);font:inherit;font-size:12px;font-weight:600;cursor:pointer}
.mm-segmented button[aria-pressed="true"]{background:var(--mm-ui-accent-soft);color:var(--mm-ui-accent)}
.mm-segmented button[aria-busy="true"]{cursor:progress}
.mm-segmented button:focus-visible{outline:2px solid var(--mm-ui-accent);outline-offset:2px}
.mm-view-switch__status{color:var(--mm-ui-muted);font-size:12px}
.mm-view-switch__status:empty{display:none}
.mm-player__header .mm-player__title{margin:0;color:var(--mm-ui-ink);font-size:19px;font-weight:650;line-height:1.3;letter-spacing:-.01em}
.mm-stage__svg:empty{aspect-ratio:16/9}
.mm-stage__three{position:relative;width:100%}
.mm-stage__three .mm-three{border-radius:0}
.mm-note{margin:0;padding:12px 20px;color:var(--mm-ui-muted)}.mm-note strong{color:var(--mm-ui-ink)}
.mm-note:empty{display:none}
.mm-player .mm-stage{border-block-end:0}.mm-note,.mm-controls{border-block-start:1px solid var(--mm-ui-line)}
.mm-error{padding:18px 20px;border-inline-start:4px solid var(--mm-ui-alert);color:var(--mm-ui-ink);overflow-wrap:anywhere}.mm-error ul{margin:8px 0 0;padding-inline-start:20px}.mm-error li{font:13px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap}`;
