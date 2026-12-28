/**
 * Styles of the figure frame and its labels, scoped to `.mm-three`. `--mm-three-theme` carries the page's theme,
 * by the rules the SVG renderer follows; the stage reads it and sets `mm-three--dark`, which picks the colours.
 */
export const stageCss = `
.mm-three{--mm-three-theme:light;--halo:#f3f6fb;--ink:#15213b;--sub:#4f5d75;--paper:#fff;--accent:#2563eb;--alert:#cf3339;--chain:#96398f;position:relative;width:100%;height:100%;aspect-ratio:16/9;overflow:hidden;border-radius:inherit;container-type:inline-size;font-family:var(--mm-font,Inter,system-ui,sans-serif);background:radial-gradient(120% 90% at 50% 38%,#fbfcfe 0,#eaeff8 70%,#dde5f2 100%)}
:where([data-theme=dark],.mm-theme-dark) .mm-three{--mm-three-theme:dark}
@media(prefers-color-scheme:dark){:where(:root:not([data-theme=light])) .mm-three{--mm-three-theme:dark}}
.mm-three--dark{--halo:#121a2b;--ink:#e7ecf6;--sub:#a3b0c6;--paper:#141b2b;--accent:#6ea0ff;--alert:#ff8080;--chain:#e79be3;background:radial-gradient(120% 90% at 50% 38%,#1b2438 0,#101728 65%,#0a0f1b 100%)}
.mm-three canvas{position:absolute;inset:0;display:block;cursor:grab}.mm-three canvas:active{cursor:grabbing}
.mm-three__labels{position:absolute;inset:0;overflow:hidden;pointer-events:none}
.mm-three__leaders{position:absolute;inset:0;width:100%;height:100%}.mm-three__leaders path{opacity:var(--shown,1)}
.mm-three__halo{fill:none;stroke:var(--halo);stroke-width:4.5;stroke-linecap:round;stroke-opacity:.75}
.mm-three__line{fill:none;stroke:var(--sub);stroke-width:1.4;stroke-linecap:round}
.mm-three__head{fill:var(--sub);stroke:var(--halo);stroke-width:2;stroke-opacity:.75;paint-order:stroke;stroke-linejoin:round}
.mm-three__line--alert{stroke:var(--alert)}.mm-three__head--alert{fill:var(--alert)}.mm-three__line--chain{stroke:var(--chain)}.mm-three__head--chain{fill:var(--chain)}
.mm-three__line--annotation-note{stroke:var(--accent);stroke-dasharray:3 2.5}.mm-three__head--annotation-note{fill:var(--accent)}
.mm-three__line--annotation-alert{stroke:var(--alert)}.mm-three__head--annotation-alert{fill:var(--alert)}
.mm-three__line--selected{stroke:var(--mm-ui-accent,var(--accent));stroke-width:2}.mm-three__head--selected{fill:var(--mm-ui-accent,var(--accent))}
.mm-three__tag{position:absolute;left:0;top:0;white-space:nowrap;line-height:1.35;color:var(--ink);opacity:var(--shown,1)}
.mm-three__tag--pill{font-size:13px;font-weight:650;padding:4px 11px;border-radius:99px;background:color-mix(in srgb,var(--actor) 13%,var(--paper));border:1px solid color-mix(in srgb,var(--actor) 45%,var(--paper));color:color-mix(in srgb,var(--actor) 45%,var(--ink))}
.mm-three__tag--selected{border-color:var(--mm-ui-accent,var(--accent));box-shadow:0 0 0 2px color-mix(in srgb,var(--mm-ui-accent,var(--accent)) 28%,transparent);background:color-mix(in srgb,var(--actor) 22%,var(--paper))}
.mm-three__tag--ghost{border-style:dashed;background:none}
.mm-three__tag--annotation{font-size:12px;font-weight:550;padding:4px 10px;border-radius:8px;max-width:220px;white-space:normal;text-align:center}
.mm-three__tag--annotation-note{background:color-mix(in srgb,var(--paper) 94%,var(--accent));border:1px solid color-mix(in srgb,var(--accent) 45%,var(--paper));color:var(--ink)}
.mm-three__tag--annotation-alert{background:color-mix(in srgb,var(--alert) 12%,var(--paper));border:1px solid color-mix(in srgb,var(--alert) 62%,var(--paper));color:var(--alert);font-weight:650}
.mm-three__tag--alert,.mm-three__tag--chain,.mm-three__tag--end,.mm-three__tag--area{text-shadow:0 0 3px var(--halo),0 0 3px var(--halo),0 0 5px var(--halo)}
.mm-three__tag--alert{font-size:13px;font-weight:650;color:var(--alert)}.mm-three__tag--chain{font-size:12px;font-weight:600;color:var(--chain)}.mm-three__tag--end{font-size:11px;font-weight:700;color:var(--sub)}
.mm-three__tag--area{font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--sub);opacity:1}.mm-three__tag--membrane{color:var(--ink)}
@container (max-width:560px){.mm-three__tag--pill{font-size:11px;padding:3px 8px}.mm-three__tag--alert,.mm-three__tag--chain{font-size:11px}.mm-three__tag--annotation{font-size:11px;padding:3px 8px;max-width:170px}}
`;
