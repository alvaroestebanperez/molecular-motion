import { playerCss, UI_TOKENS } from '@molecular-motion/svg/dom';

/**
 * Styles for the React building blocks. Everything reads CSS custom properties, so hosts theme the
 * components by overriding `--mm-*` tokens; light values are the default, dark values apply under
 * `[data-theme=dark]`, `.mm-theme-dark`, or the OS preference when no light theme is forced.
 */
export const uiCss = `
:root{${UI_TOKENS.light}}
:root[data-theme=dark],.mm-theme-dark{${UI_TOKENS.dark}}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]){${UI_TOKENS.dark}}}

${playerCss}
:is(.mm-timeline__step,.mm-thumbnail,.mm-tabs button):focus-visible{outline:2px solid var(--mm-ui-accent);outline-offset:2px}

.mm-timeline{margin:0;padding:0;list-style:none}
.mm-timeline__step{display:flex;gap:12px;width:100%;padding:9px 10px;border:0;border-radius:10px;background:transparent;color:inherit;text-align:left;cursor:pointer;transition:background .2s}
.mm-timeline__step:hover{background:var(--mm-ui-raised)}
.mm-timeline__step.is-active{background:var(--mm-ui-accent-soft)}
.mm-timeline__number{display:grid;place-items:center;flex:none;width:24px;height:24px;margin-top:1px;border-radius:50%;background:var(--mm-ui-line);color:var(--mm-ui-muted);font-size:11.5px;font-weight:650;font-variant-numeric:tabular-nums;transition:background .2s,color .2s}
.mm-timeline__step.is-past .mm-timeline__number{background:color-mix(in srgb,var(--mm-ui-accent) 16%,var(--mm-ui-line));color:var(--mm-ui-accent)}
.mm-timeline__step.is-active .mm-timeline__number{background:var(--mm-ui-accent);color:var(--mm-ui-on-accent)}
.mm-timeline__text{display:grid;gap:2px;min-width:0}.mm-timeline__text strong{color:var(--mm-ui-ink);font-size:14px;font-weight:600}.mm-timeline__text small{color:var(--mm-ui-muted);font-size:12.5px;line-height:1.35}

.mm-thumbnails{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(200px,1fr);gap:12px;margin:0;padding:2px 2px 8px;overflow-x:auto;list-style:none;scroll-snap-type:x proximity;scrollbar-width:thin}
.mm-thumbnails li{scroll-snap-align:start}
.mm-thumbnail{display:grid;width:100%;padding:0;overflow:hidden;border:1px solid var(--mm-ui-line);border-radius:12px;background:var(--mm-ui-canvas);color:inherit;text-align:left;cursor:pointer;transition:border-color .2s,box-shadow .2s}
.mm-thumbnail:hover{border-color:color-mix(in srgb,var(--mm-ui-accent) 40%,var(--mm-ui-line))}
.mm-thumbnail.is-active{border-color:var(--mm-ui-accent);box-shadow:0 0 0 1px var(--mm-ui-accent)}
.mm-thumbnail__title{display:flex;align-items:center;gap:8px;padding:10px 12px 0;color:var(--mm-ui-ink);font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mm-thumbnail__number{display:grid;place-items:center;flex:none;width:20px;height:20px;border-radius:50%;background:var(--mm-ui-line);color:var(--mm-ui-muted);font-size:10.5px}
.mm-thumbnail.is-active .mm-thumbnail__number{background:var(--mm-ui-accent);color:var(--mm-ui-on-accent)}
.mm-thumbnail__art{aspect-ratio:2/1;overflow:hidden}.mm-thumbnail__art .mm-svg{height:100%}

.mm-details{display:flex;flex-direction:column;min-height:0}
.mm-tabs{display:flex;gap:4px;border-bottom:1px solid var(--mm-ui-line)}
.mm-tabs button{position:relative;padding:12px 10px 11px;border:0;background:transparent;color:var(--mm-ui-muted);font-size:13.5px;font-weight:550;cursor:pointer;white-space:nowrap}
.mm-tabs button[aria-selected=true]{color:var(--mm-ui-accent)}.mm-tabs button[aria-selected=true]::after{content:"";position:absolute;inset:auto 6px -1px;height:2px;border-radius:2px;background:var(--mm-ui-accent)}
.mm-tabpanel{padding:18px 4px 4px;outline:none;overflow:auto}
.mm-prose{margin:0 0 20px;color:var(--mm-ui-ink);font-size:14.5px;line-height:1.65}
.mm-empty{margin:0 0 16px;color:var(--mm-ui-faint);font-size:13.5px}
.mm-events{margin-bottom:22px;padding:14px 16px;border:1px solid var(--mm-ui-line);border-radius:12px}
.mm-events h3,.mm-subheading{margin:0 0 12px;color:var(--mm-ui-ink);font-size:14.5px;font-weight:650}.mm-subheading{margin-top:4px}
.mm-events ol{display:grid;gap:10px;margin:0;padding:0;list-style:none}
.mm-events li{display:flex;gap:11px;color:var(--mm-ui-ink);font-size:13.5px;line-height:1.45}
.mm-events li span{display:grid;place-items:center;flex:none;width:22px;height:22px;border-radius:50%;background:var(--mm-ui-accent);color:var(--mm-ui-on-accent);font-size:11px;font-weight:650}
.mm-references{display:grid;gap:14px;margin:0 0 20px;padding:0;list-style:none}.mm-references li{display:flex;gap:11px}
.mm-references__index{display:grid;place-items:center;flex:none;width:22px;height:22px;border-radius:50%;border:1px solid var(--mm-ui-line);color:var(--mm-ui-muted);font-size:11px}
.mm-references__ids{display:flex;flex-wrap:wrap;gap:2px 12px}
.mm-references a{display:inline-flex;align-items:center;gap:4px;color:var(--mm-ui-accent);font-size:13.5px;font-weight:600;text-decoration:none}.mm-references a:hover{text-decoration:underline}.mm-references a svg{opacity:.55}
.mm-references cite{display:block;margin-top:2px;color:var(--mm-ui-muted);font-size:12.5px}
.mm-actors{display:grid;gap:10px;margin:0 0 20px;padding:0;list-style:none}
.mm-actors li{padding:12px 14px;border:1px solid var(--mm-ui-line);border-radius:12px;transition:border-color .2s}.mm-actors li.is-selected{border-color:var(--mm-ui-accent)}
.mm-actors strong{display:flex;align-items:center;gap:8px;color:var(--mm-ui-ink);font-size:14px}.mm-actors strong i{width:10px;height:10px;border-radius:50%;background:var(--mm-actor)}
.mm-actors p{margin:4px 0 0;color:var(--mm-ui-muted);font-size:13px;line-height:1.45}
.mm-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px}
.mm-chip{padding:3px 8px;border-radius:99px;background:var(--mm-ui-raised);box-shadow:inset 0 0 0 1px var(--mm-ui-line);color:var(--mm-ui-ink);font-size:11.5px;font-weight:550}
.mm-chip--active{background:#16a34a1a;box-shadow:none;color:#15803d}.mm-chip--inhibited{background:#e5484d1a;box-shadow:none;color:var(--mm-ui-alert)}.mm-chip--inactive,.mm-chip--muted{color:var(--mm-ui-muted)}.mm-chip--alert{background:#e5484d14;box-shadow:none;color:var(--mm-ui-alert)}
:where([data-theme=dark],.mm-theme-dark) .mm-chip--active{color:#4ade80}
.mm-plain{margin:0;padding:0;list-style:none;color:var(--mm-ui-muted);font-size:13px}

.mm-vocabulary{display:grid;gap:18px;color:var(--mm-ui-ink);font-family:var(--mm-font,Inter,system-ui,sans-serif)}
.mm-vocabulary-section{overflow:hidden;border:1px solid var(--mm-ui-line);border-radius:14px;background:var(--mm-ui-surface)}
.mm-vocabulary-section>h2{margin:0;padding:8px 13px;border-bottom:1px solid var(--mm-ui-line);background:color-mix(in srgb,var(--mm-section,#dbeafe) var(--mm-ui-section-tint),var(--mm-ui-surface));font-size:16px;line-height:1.3}
.mm-vocabulary-section--enzymatic-actions{--mm-section:#dbeafe}.mm-vocabulary-section--proteins,.mm-vocabulary-section--protein-identity,.mm-vocabulary-section--interactions{--mm-section:#d8f1ed}.mm-vocabulary-section--small-molecules{--mm-section:#fce1e7}.mm-vocabulary-section--nucleic-acids,.mm-vocabulary-section--gene-expression{--mm-section:#ffedd5}.mm-vocabulary-section--dna-damage{--mm-section:#fce7f3}.mm-vocabulary-section--modifications,.mm-vocabulary-section--molecular-events{--mm-section:#ede9fe}.mm-vocabulary-section--compartments,.mm-vocabulary-section--membranes,.mm-vocabulary-section--receptors-complexes{--mm-section:#dbeafe}.mm-vocabulary-section--test-scenes{--mm-section:#dcfce7}
.mm-vocabulary-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
.mm-vocabulary-card{display:grid;grid-template-rows:auto 1fr;min-height:250px;padding:12px;border-right:1px solid var(--mm-ui-line);border-bottom:1px solid var(--mm-ui-line);background:linear-gradient(145deg,var(--mm-ui-surface),color-mix(in srgb,var(--mm-section,#dbeafe) 17%,var(--mm-ui-surface)))}
.mm-vocabulary-card header{position:relative;z-index:1}.mm-vocabulary-card h3{margin:0;color:var(--mm-ui-ink);font-size:15px;line-height:1.25}.mm-vocabulary-card p{min-height:38px;margin:3px 0 0;color:var(--mm-ui-muted);font-size:12px;line-height:1.35}
.mm-vocabulary-glyph{display:grid;place-items:center;align-self:end;width:100%;min-width:0;transition:opacity .3s,filter .3s,transform .3s}.mm-vocabulary-glyph .mm-vocab__svg{width:100%;height:auto;color:var(--mm-ui-ink)}
.mm-vocabulary-glyph[data-state=inactive]{opacity:.38;filter:saturate(.35);transform:scale(.96)}.mm-vocabulary-glyph[data-state=active]{filter:drop-shadow(0 0 10px color-mix(in srgb,var(--mm-ui-accent) 42%,transparent));animation:mm-vocabulary-active 2.4s ease-in-out infinite}
@keyframes mm-vocabulary-active{50%{transform:translateY(-2px)}}
@media(prefers-reduced-motion:reduce){.mm-vocabulary-glyph{transition:none}.mm-vocabulary-glyph[data-state=active]{animation:none}:is(.mm-timeline__step,.mm-timeline__number,.mm-thumbnail,.mm-actors li){transition:none}}
`;
