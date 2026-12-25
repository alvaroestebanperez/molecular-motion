/** Colours of the player around the figure (`--mm-ui-*`), light and dark. The figure's own are `THEME_TOKENS`. */
export const UI_TOKENS = {
  light: '--mm-ui-bg:#f6f8fb;--mm-ui-surface:#ffffff;--mm-ui-raised:#f9fafc;--mm-ui-canvas:#f5f7fb;--mm-ui-ink:#15213b;--mm-ui-muted:#4f5d75;--mm-ui-faint:#98a3b5;--mm-ui-line:#e3e8f0;--mm-ui-accent:#2563eb;--mm-ui-accent-soft:#2563eb14;--mm-ui-on-accent:#ffffff;--mm-ui-alert:#e5484d;--mm-ui-section-tint:55%',
  dark: '--mm-ui-bg:#0b1020;--mm-ui-surface:#111829;--mm-ui-raised:#161f33;--mm-ui-canvas:#0e1422;--mm-ui-ink:#e7ecf6;--mm-ui-muted:#93a1b8;--mm-ui-faint:#5f6c84;--mm-ui-line:#232d44;--mm-ui-accent:#6ea0ff;--mm-ui-accent-soft:#6ea0ff1f;--mm-ui-on-accent:#0b1020;--mm-ui-alert:#ff6b6b;--mm-ui-section-tint:16%',
} as const;

/** Styles of the stage, the playback controls and the player around them. They read `UI_TOKENS`, which the host declares. */
export const playerCss = `
.mm-stage{position:relative;background:var(--mm-ui-canvas);border-radius:inherit;outline:none}
.mm-stage:focus-visible{box-shadow:inset 0 0 0 2px var(--mm-ui-accent)}
.mm-stage .mm-svg{--mm-accent:var(--mm-ui-accent)}

.mm-icon-button,.mm-controls__play{display:inline-grid;place-items:center;flex:none;border:0;background:transparent;color:var(--mm-ui-ink);cursor:pointer;transition:background .2s,color .2s,transform .2s}
.mm-icon-button{width:36px;height:36px;border-radius:9px}.mm-icon-button:hover:not(:disabled,[aria-disabled=true]){background:var(--mm-ui-accent-soft);color:var(--mm-ui-accent)}.mm-icon-button:is(:disabled,[aria-disabled=true]){opacity:.3;cursor:default}
.mm-controls__play{width:48px;height:48px;border-radius:50%;background:var(--mm-ui-accent);color:var(--mm-ui-on-accent);box-shadow:0 6px 18px -8px var(--mm-ui-accent)}.mm-controls__play:hover{transform:scale(1.04)}
:is(.mm-icon-button,.mm-controls__play,.mm-scrubber button):focus-visible{outline:2px solid var(--mm-ui-accent);outline-offset:2px}

.mm-controls{display:flex;align-items:center;gap:6px;min-width:0}
.mm-scrubber{position:relative;flex:1;min-width:120px;margin:0 14px;padding-top:18px}
.mm-scrubber__count{position:absolute;top:-2px;left:50%;transform:translateX(-50%);color:var(--mm-ui-ink);font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.mm-scrubber__track{display:flex;justify-content:space-between;align-items:center;margin:0;padding:0;list-style:none;background:linear-gradient(var(--mm-ui-line),var(--mm-ui-line)) center/100% 2px no-repeat}
.mm-scrubber__track button{position:relative;display:block;width:12px;height:12px;padding:0;border:2px solid var(--mm-ui-surface);border-radius:50%;background:var(--mm-ui-line);box-shadow:0 0 0 1px var(--mm-ui-line);cursor:pointer;transition:transform .2s,background .2s}
.mm-scrubber__track button.is-past{background:color-mix(in srgb,var(--mm-ui-accent) 45%,var(--mm-ui-line));box-shadow:none}
.mm-scrubber__track button.is-active{transform:scale(1.35);background:var(--mm-ui-accent);box-shadow:0 0 0 3px var(--mm-ui-accent-soft)}
.mm-scrubber__track button:hover{transform:scale(1.25)}
.mm-scrubber__track button::after{content:"";position:absolute;inset:-10px -8px}

.mm-switch{display:inline-flex;align-items:center;gap:8px;margin:0 6px;color:var(--mm-ui-muted);font-size:13px;cursor:pointer;user-select:none}
.mm-switch input{position:absolute;opacity:0;pointer-events:none}.mm-switch i{position:relative;width:34px;height:20px;border-radius:99px;background:var(--mm-ui-line);transition:background .2s}
.mm-switch i::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--mm-ui-surface);box-shadow:0 1px 2px #0003;transition:transform .2s}
.mm-switch input:checked+i{background:var(--mm-ui-accent)}.mm-switch input:checked+i::after{transform:translateX(14px)}.mm-switch input:focus-visible+i{outline:2px solid var(--mm-ui-accent);outline-offset:2px}

.mm-player{overflow:hidden;border:1px solid var(--mm-ui-line);border-radius:16px;background:var(--mm-ui-surface);color:var(--mm-ui-ink);font-family:var(--mm-font,Inter,system-ui,sans-serif)}
.mm-player__header{padding:18px 20px 12px}.mm-player__eyebrow{margin:0 0 4px;color:var(--mm-ui-muted);font-size:12.5px}.mm-player__header h2{margin:0;font-size:clamp(18px,2.4vw,24px);letter-spacing:-.01em}.mm-player__header p{margin:6px 0 0;color:var(--mm-ui-muted);font-size:14px}
.mm-player .mm-stage{border-block:1px solid var(--mm-ui-line)}
.mm-player .mm-controls{padding:12px 14px}
@media(prefers-reduced-motion:reduce){:is(.mm-icon-button,.mm-controls__play,.mm-scrubber__track button,.mm-switch i,.mm-switch i::after){transition:none}:is(.mm-controls__play,.mm-scrubber__track button):hover{transform:none}.mm-scrubber__track button.is-active{transform:scale(1.35)}}
@media(max-width:640px){.mm-controls{flex-wrap:wrap}.mm-scrubber{order:-1;flex-basis:100%;margin:0 4px 6px}.mm-switch span{display:none}}
`;
