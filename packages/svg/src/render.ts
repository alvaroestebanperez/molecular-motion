import { renderRepeatedMarker } from './repeated-marker';
import type { LesionType } from '@molecular-motion/core';
import {
  annotationLines, areaLabels, actorRepeatedMarker, actorChainGeometry, actorChainReach, actorParticles, chainBase, chainGeometry, hashString, helixPhase, helixY, HELIX, MOLECULE_ACTOR_SCALE, moleculeAtoms, moleculeTopology, calloutText, CHAIN_CALLOUT_PLACES, freeStrandEnds, JOIN, joinGeometry, labelBox, labelGeometry, pairingGeometry, pairingLoopGeometry, relaxedAt, strandIndex, strandMissingAt,
  type SceneActor, type SceneAnnotation, type SceneConnection, type SceneJoin, type SceneMembrane, type SceneNucleicAcid, type SceneRegion, type SvgScene,
} from './scene';
import { geometryFrame, type FramePairing, type GeometryFrame } from './frame';
import { coordinateMapOf } from './coordinate-map';
import { mix, primitiveCss, renderMembranePrimitive, renderSmallMoleculePrimitive, renderInteractionPrimitive, renderModificationPrimitive, renderProteinSurface, renderProteinInhibition, type ModificationVisualKind } from './primitives';

import { renderProteinVisualSurface } from './protein-assembly';
export { mix };

export interface RenderOptions {
  /** Unique per SVG in the document: gradient and filter ids are derived from it. */
  idPrefix?: string;
  selectedActor?: string | null;
  /** Thumbnail mode: no labels, no out-of-focus actors, not interactive. */
  compact?: boolean;
  /** Actors are focusable buttons (default). False for static output such as exported files. */
  interactive?: boolean;
  /**
   * One tab stop for copies that are identical in this step (`SceneActor.identical`): the first stays
   * in the tab order and says how many it stands for; the others remain clickable. Off by default.
   */
  groupIdenticalCopies?: boolean;
}

const escape = (value: string) => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]!));
const round = (value: number) => Math.round(value * 10) / 10;
/** Opacity of a cross-fade (ADR 0004 §6): finer than a coordinate, so the two halves always sum to one. */
const fade = (value: number) => Math.round(value * 100) / 100;

/** Text shown next to a lesion. Lesion types are schema vocabulary, so the renderer may name them. */
export const LESION_LABELS: Record<LesionType, string> = {
  'base-damage': 'Damaged base',
  'abasic-site': 'AP site',
  'single-strand-break': 'Single-strand break (SSB)',
  nick: 'Nick',
  'double-strand-break': 'Double-strand break (DSB)',
  adduct: 'DNA adduct',
};

/**
 * Serialise a scene to SVG. Every element that persists between steps carries a stable `data-key`
 * inside a `data-layer` group, so hosts can patch the DOM and let CSS transitions animate movement.
 */
export function renderSvg(scene: SvgScene, options: RenderOptions = {}): string {
  const prefix = escape(options.idPrefix ?? 'mm');
  const compact = options.compact ?? false;
  const actors = compact ? scene.actors.filter(actor => !actor.ghost) : scene.actors;
  const colors = [...new Set(actors.map(actor => actor.color))];

  const defs = `<defs>${colors.map((color, index) => sphereGradient(`${prefix}-g${index}`, color) + haloGradient(`${prefix}-halo-${index}`, color)).join('')}`
    + `<radialGradient id="${prefix}-alert"><stop offset="0" stop-color="var(--mm-alert)" stop-opacity=".55"/><stop offset="1" stop-color="var(--mm-alert)" stop-opacity="0"/></radialGradient>`
    + `<filter id="${prefix}-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.2"/></filter></defs>`;
  const { acids, pairings, joins } = nucleicLayerMarkup(geometryFrame(scene), prefix, { junctionMarks: !compact });
  const footprints = scene.footprints.map(mark => `<rect class="mm-footprint" data-key="footprint:${escape(mark.id)}" x="${round(mark.x)}" y="${round(mark.y)}" width="${round(mark.width)}" height="${round(mark.height)}" rx="7" style="--mm-actor:${escape(mark.color)}" aria-hidden="true"/>`).join('');
  const connections = scene.connections.map(bindingConnection).join('');
  const actorMarkup = actors.map(actor => actorGroup(actor, `${prefix}-g${colors.indexOf(actor.color)}`, `${prefix}-halo-${colors.indexOf(actor.color)}`, prefix, options.selectedActor === actor.id, compact || options.interactive === false, options.groupIdenticalCopies === true)).join('');
  const labels = compact ? '' : [
    ...actors.filter(actor => actor.group?.lead !== false).map(actor => actorLabel(actor)),
    ...actors.filter(actor => actor.chain).map(actor => chainLabel(actor)),
    ...scene.lesions.map(lesion => lesionLabel(lesion, actors, scene.width)),
  ].join('');
  const annotations = compact || !scene.annotations?.length ? '' : scene.annotations.map(annotationMarkup).join('');

  const summary = describeScene(scene);
  const viewBox = compact
    ? focusViewBox(scene, actors)
    : scene.focusBox
      ? `${round(scene.focusBox.x)} ${round(scene.focusBox.y)} ${round(scene.focusBox.width)} ${round(scene.focusBox.height)}`
      : `0 0 ${scene.width} ${scene.height}`;
  return `<svg class="mm-svg${compact ? ' mm-svg--compact' : ''}" viewBox="${viewBox}" role="img" aria-labelledby="${prefix}-title ${prefix}-description" xmlns="http://www.w3.org/2000/svg">`
    + `<title id="${prefix}-title">${escape(scene.title)}</title><desc id="${prefix}-description">${escape([scene.description, summary].filter(Boolean).join(' '))}</desc>`
    + `<g data-layer="defs">${defs}</g>`
    // Under the molecules: a mark on the strands an instance also holds, without hiding them.
    + (footprints ? `<g class="mm-layer" data-layer="footprints">${footprints}</g>` : '')
    // Only documents that draw a region or a membrane get these layers, so every other document renders exactly as before.
    + (scene.regions.length ? `<g class="mm-layer" data-layer="regions" aria-hidden="true">${scene.regions.map(region => regionLayer(region, scene)).join('')}</g>` : '')
    + (scene.membranes.length ? `<g class="mm-layer" data-layer="membranes" aria-hidden="true">${scene.membranes.map(membrane => membraneLayer(membrane, scene)).join('')}</g>` : '')
    + `<g class="mm-layer" data-layer="acids">${acids}</g>`
    // Only documents with pairings get this layer, so every other document renders exactly as before.
    + (pairings ? `<g class="mm-layer" data-layer="pairings">${pairings}</g>` : '')
    // Links of covalent joins (ADR 0004 §5.10): a layer of the composition, above the strands they attach to.
    // Only documents with joins get it, so every other document renders exactly as before.
    + (joins ? `<g class="mm-layer" data-layer="joins">${joins}</g>` : '')
    + `<g class="mm-layer" data-layer="connections">${connections}</g>`
    + `<g class="mm-layer" data-layer="actors">${actorMarkup}</g>`
    + `<g class="mm-layer" data-layer="labels">${labels}</g>`
    // Only steps with annotations get this layer, so every other document renders byte-identically as before.
    + (annotations ? `<g class="mm-layer" data-layer="annotations">${annotations}</g>` : '') + '</svg>';
}

/**
 * A `boundTo` relation. Contact (the default) draws no line, because a line must never stand in
 * for molecular contact: only the shared `contact` interaction (a soft shadow in the crevice, under
 * the actors) keyed and positioned by transform, so it follows the actors between steps. A dotted
 * `relation` remains only when the layout could not put the actors in contact.
 */
function bindingConnection(connection: SceneConnection): string {
  const key = `connection:${escape(connection.source)}:${escape(connection.target)}`;
  const ends = (from: { x: number; y: number }, to: { x: number; y: number }) => [{ id: connection.source, ...from }, { id: connection.target, ...to }];
  if ((connection.kind ?? 'relation') === 'contact') {
    const x = (connection.from.x + connection.to.x) / 2; const y = (connection.from.y + connection.to.y) / 2;
    const half = { x: round((connection.from.x - connection.to.x) / 2), y: round((connection.from.y - connection.to.y) / 2) };
    return `<g class="mm-binding mm-binding--contact" data-key="${key}" style="transform:translate(${round(x)}px,${round(y)}px)" aria-hidden="true">`
      + `${renderInteractionPrimitive(ends(half, { x: -half.x, y: -half.y }), { kind: 'contact' })}</g>`;
  }
  const from = { x: round(connection.from.x), y: round(connection.from.y) }; const to = { x: round(connection.to.x), y: round(connection.to.y) };
  return `<g class="mm-binding mm-binding--relation" data-key="${key}" aria-hidden="true">${renderInteractionPrimitive(ends(from, to), { kind: 'relation' })}</g>`;
}

/**
 * Crop around the action for thumbnails: the bounding box of actors, chains, and lesions (or the
 * middle of the helix when nothing else is shown), widened to a 2:1 frame.
 */
function focusViewBox(scene: SvgScene, actors: SceneActor[]): string {
  const acid = scene.nucleicAcids[0];
  const boxes = actors.map(actor => {
    const repeated = actorRepeatedMarker(actor);
    if (repeated) { const [l,t,r,b] = repeated.bounds; return [actor.x + Math.min(-actor.radius,l), actor.y + Math.min(-actor.radius,t), actor.x + Math.max(actor.radius,r), actor.y + Math.max(actor.radius,b)]; }
    const reach = actor.chain ? Math.max(actor.radius, actorChainReach(actor)) : actor.radius;
    const tip = actor.chain ? { x: actor.x + Math.cos(actor.chain.angle) * reach, y: actor.y + Math.sin(actor.chain.angle) * reach } : actor;
    return [Math.min(actor.x - actor.radius, tip.x - 8), Math.min(actor.y - actor.radius, tip.y - 8), Math.max(actor.x + actor.radius, tip.x + 8), Math.max(actor.y + actor.radius, tip.y + 8)];
  });
  for (const lesion of scene.lesions) boxes.push([lesion.x - 60, lesion.y - 40, lesion.x + 60, lesion.y + 40]);
  if (acid) {
    const center = acid.sites[0]?.x ?? scene.width / 2;
    boxes.push([center - 150, acid.y - HELIX.amplitude - 30, center + 150, acid.y + HELIX.amplitude + 16]);
  }
  // Strands paired across molecules are part of the action: keep the whole stretch and its partner in frame.
  for (const segment of scene.pairings.flatMap(pairing => pairing.segments)) {
    const points = pairingGeometry(scene, segment)?.points ?? [];
    const host = scene.nucleicAcids.find(item => item.id === segment.host.acid);
    if (!points.length || !host) continue;
    const xs = points.map(point => point.x); const ys = points.map(point => point.y);
    boxes.push([Math.min(...xs) - 20, Math.min(...ys, host.y - HELIX.amplitude - 20), Math.max(...xs) + 20, Math.max(...ys, host.y + HELIX.amplitude + 20)]);
  }
  if (!boxes.length) return `0 0 ${scene.width} ${scene.height}`;
  let [x0, y0, x1, y1] = [Math.min(...boxes.map(b => b[0]!)), Math.min(...boxes.map(b => b[1]!)), Math.max(...boxes.map(b => b[2]!)), Math.max(...boxes.map(b => b[3]!))];
  const padding = 18;
  x0 -= padding; y0 -= padding; x1 += padding; y1 += padding;
  let width = x1 - x0;
  let height = y1 - y0;
  if (width < height * 2) { x0 -= (height * 2 - width) / 2; width = height * 2; }
  else { y0 -= (width / 2 - height) / 2; height = width / 2; }
  return `${round(x0)} ${round(y0)} ${round(width)} ${round(height)}`;
}

/** Plain-language summary of what is on screen, for the SVG description. */
export function describeScene(scene: SvgScene): string {
  const labels = new Map([...scene.nucleicAcids, ...scene.actors].map(item => [item.id, item.label]));
  const target = (reference: string) => {
    const [actor, site] = reference.split('.');
    return site ? `${labels.get(actor!) ?? actor} (${site})` : labels.get(actor!) ?? reference;
  };
  // Copies are described once, by their lead, with a count.
  const parts = scene.actors.filter(actor => !actor.ghost && actor.group?.lead !== false).map(actor => {
    const facts = [actor.activity, actor.boundTo && `bound to ${target(actor.boundTo)}`, actor.chain && `carrying ${actor.chain.label}`].filter(Boolean);
    const name = calloutText(actor);
    return facts.length ? `${name} (${facts.join(', ')})` : name;
  });
  const lesions = scene.lesions.map(lesion => `${LESION_LABELS[lesion.type]} at ${target(lesion.target)}${lesion.strand === 'bottom' ? ' on the bottom strand' : ''}`);
  const strands = scene.nucleicAcids.flatMap(acid => {
    const facts = [
      ...(acid.missing ?? []).map(range => `${range.strand} strand missing ${range.from}–${range.to} (${range.strand === 'top' ? 'bottom' : 'top'} strand single-stranded)`),
      ...(acid.nascent ?? []).map(range => `${range.strand} strand newly synthesised ${range.from}–${range.to}`),
      ...(acid.open ?? []).map(range => `unwound ${range.from}–${range.to}`),
      ...(acid.excised ?? []).map(range => `${range.from}–${range.to} excised, its flanks joined`),
    ];
    return facts.length ? [`${acid.label}: ${facts.join('; ')}`] : [];
  });
  // Structure only: which strand is paired with which, and what that leaves unpaired. No named structures.
  const span = (item: { acid: string; strand: string; from: number; to: number }) => `${labels.get(item.acid) ?? item.acid} ${item.strand} strand ${item.from}–${item.to}`;
  const paired = scene.pairings.flatMap(pairing => [
    ...pairing.segments.map(segment =>
      [`${span(segment.traveller)} paired with ${span(segment.host)}`, ...segment.unpaired.map(item => `${span(item)} unpaired`)].join('; ')),
    ...(pairing.loops ?? []).map(loop => {
      const left = pairing.segments[loop.from]!;
      const excisedId = loop.excisionOn === 'traveller' ? left.traveller.acid : left.host.acid;
      return `${labels.get(left.traveller.acid) ?? left.traveller.acid} ${left.traveller.strand} strand loops continuously across the excision on ${labels.get(excisedId) ?? excisedId}`;
    }),
  ]);
  // A join in words, from material identity alone (ADR 0004 §5.8): which strand of which molecule continues as which. No products, no named outcome.
  const joined = (scene.joins ?? []).map(({ from, to, broken }) =>
    `${labels.get(from.acid) ?? from.acid} ${from.strand} strand ${broken ? 'was joined to' : 'continues as'} ${labels.get(to.acid) ?? to.acid} ${to.strand} strand at ${from.at}`
    + `${to.at === from.at ? '' : ` (${to.at} on ${labels.get(to.acid) ?? to.acid})`}${broken ? ', and that bond is broken' : ''}`);
  // One sentence per molecule species and molecule it also rests on.
  const held = new Map<string, { label: string; acid: string; from: number; to: number; count: number }>();
  for (const mark of scene.footprints) {
    const entry = held.get(`${mark.actor}@${mark.acid}`) ?? { label: mark.label, acid: mark.acid, from: mark.from, to: mark.to, count: 0 };
    held.set(`${mark.actor}@${mark.acid}`, { ...entry, from: Math.min(entry.from, mark.from), to: Math.max(entry.to, mark.to), count: entry.count + 1 });
  }
  const resting = [...held.values()].map(item => `${item.label}${item.count > 1 ? ` ×${item.count}` : ''} also on ${labels.get(item.acid) ?? item.acid} ${item.from}–${item.to}`);
  const notes = (scene.annotations ?? []).map(annotation => `${annotation.emphasis === 'alert' ? 'Alert' : 'Note'} on ${target(annotation.target)}: ${annotation.text}`);
  return [
    parts.length && `Shown: ${parts.join('; ')}.`, resting.length && `Occupancy: ${resting.join('; ')}.`, lesions.length && `Lesions: ${lesions.join('; ')}.`,
    strands.length && `Strands: ${strands.join('. ')}.`, paired.length && `Pairing: ${paired.join('. ')}.`, joined.length && `Joins: ${joined.join('. ')}.`,
    notes.length && `Annotations: ${notes.join('; ')}.`,
  ].filter(Boolean).join(' ');
}

/** Origin-colour CSS custom properties for a nucleic-acid group, omitted when no origin colour is set (ADR 0005 D2). */
function dnaColorStyle(color: string | undefined): string {
  if (!color) return '';
  const safe = escape(color);
  return ` style="--mm-dna:${safe};--mm-dna-back:color-mix(in srgb,${safe} 42%,var(--mm-surface));--mm-dna-rung:color-mix(in srgb,${safe} 62%,var(--mm-surface))"`;
}

/** Exact midpoint split (de Casteljau at t = 0.5) of a cubic Bézier curve, for two-origin join links. */
function splitCubic(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, d: { x: number; y: number }) {
  const mid = (p: { x: number; y: number }, q: { x: number; y: number }) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  const m01 = mid(a, b); const m12 = mid(b, c); const m23 = mid(c, d);
  const m012 = mid(m01, m12); const m123 = mid(m12, m23); const m = mid(m012, m123);
  const path = (p0: { x: number; y: number }, p1: { x: number; y: number }, p2: { x: number; y: number }, p3: { x: number; y: number }) =>
    `M${round(p0.x)} ${round(p0.y)}C${round(p1.x)} ${round(p1.y)} ${round(p2.x)} ${round(p2.y)} ${round(p3.x)} ${round(p3.y)}`;
  return [path(a, m01, m012, m), path(m, m123, m23, d)] as const;
}

/**
 * Strands paired across two molecules (RFC 0006 §10, ADR 0005 D1–D2): each travelling strand, its base pairs to the
 * partner, any continuous loops across an excision, and its free ends. One keyed group per strand pair, so a pairing that grows is the same element.
 */
function pairedStrands(frame: GeometryFrame, pairing: FramePairing): string {
  const line = (points: { x: number; y: number }[]) => `M${points.map(point => `${round(point.x)} ${round(point.y)}`).join('L')}`;
  const strands: string[] = [];
  // While a join fades in or out (ADR 0004 §6), the end of a displaced stretch is drawn both ways at
  // complementary opacity: continued by the link, and by the ramp to its own row that the link replaces.
  const fading: Array<{ opacity: number; d: string }> = [];
  const parts = pairing.segments.flatMap(segment => {
    const part = pairingGeometry(frame, segment, segment.travel);
    if (!part) return [];
    const ends = frame.nucleicAcids.find(acid => acid.id === segment.traveller.acid)?.away
      ?.find(range => range.strand === segment.traveller.strand && range.from === segment.traveller.from && range.to === segment.traveller.to)?.joined;
    const shares = [0, 1].map(index => ends?.[index] && ends[index]!.share < 1 ? ends[index]!.share : undefined);
    if (shares[0] === undefined && shares[1] === undefined) { strands.push(line(part.points)); return [part]; }
    const ramped = pairingGeometry(frame, segment, segment.travel, 'own-row')!;
    const last = part.points.length - 1;
    const [head, tail] = [shares[0] === undefined ? 0 : part.rampPoints, shares[1] === undefined ? last : last - part.rampPoints];
    if (tail > head) strands.push(line(part.points.slice(head, tail + 1)));
    for (const [share, from, to] of [[shares[0], 0, head], [shares[1], tail, last]] as const) {
      if (share === undefined || to <= from) continue;
      fading.push({ opacity: share, d: line(part.points.slice(from, to + 1)) }, { opacity: 1 - share, d: line(ramped.points.slice(from, to + 1)) });
    }
    return [part];
  });
  const loopParts = (pairing.loops ?? []).flatMap(loop => pairingLoopGeometry(frame, pairing.segments, loop) ?? []);
  const loopPaths = loopParts.map(part => line(part.points)).join('');
  const rungs = parts.flatMap(part => part.rungs.map(line)).join('');
  const nascent = [...parts.flatMap(part => part.nascent), ...loopParts.flatMap(part => part.nascent)].map(line).join('');
  const ends = parts.flatMap(part => part.ends).map(end => `<text class="mm-dna__polarity" x="${round(end.x)}" y="${round(end.y + 4)}">${end.label}</text>`).join('');
  const tube = (d: string) => `<g class="mm-dna__front"><path class="mm-dna__tube" d="${d}"/><path class="mm-dna__shine" d="${d}"/></g>`;
  const originColor = parts[0]?.color;
  return `<g class="mm-dna mm-pairing" data-key="pairing:${escape(pairing.key)}"${dnaColorStyle(originColor)} aria-hidden="true">`
    + `<path class="mm-dna__rungs" d="${rungs}"/>`
    + tube(strands.join(''))
    + (loopPaths ? `<g class="mm-pairing__loop">${tube(loopPaths)}</g>` : '')
    + fading.map(({ opacity, d }) => `<g class="mm-dna__fading" opacity="${fade(opacity)}">${tube(d)}</g>`).join('')
    + (nascent ? `<path class="mm-dna__nascent mm-dna__nascent--front" d="${nascent}"/>` : '')
    + ends + '</g>';
}

/**
 * The link that draws a covalent join (ADR 0004 §5.1, ADR 0005 D2–D3): a strand, from the drawn end of
 * one stretch to the drawn start of the next. One keyed group per directed join. A join whose bond is
 * broken has no link: its two ends are drawn where their own material is (§5.6).
 */
function joinLink(frame: GeometryFrame, join: SceneJoin): string {
  if (join.broken) return '';
  const geometry = joinGeometry(frame, join);
  if (!geometry) return '';
  const { from, to, controls: [first, second], fromColor, toColor } = geometry;
  const opacity = join.share === undefined ? '' : ` opacity="${fade(join.share)}"`;
  const half = (d: string, color?: string) => `<g class="mm-dna__front"${dnaColorStyle(color)}><path class="mm-dna__tube" d="${d}"/><path class="mm-dna__shine" d="${d}"/></g>`;
  if (fromColor || toColor) {
    if (fromColor === toColor) {
      const d = `M${round(from.x)} ${round(from.y)}C${round(first.x)} ${round(first.y)} ${round(second.x)} ${round(second.y)} ${round(to.x)} ${round(to.y)}`;
      return `<g class="mm-dna mm-join" data-key="join:${escape(join.key)}"${dnaColorStyle(fromColor)} aria-hidden="true"${opacity}>`
        + `<g class="mm-dna__front"><path class="mm-dna__tube" d="${d}"/><path class="mm-dna__shine" d="${d}"/></g></g>`;
    }
    const [leftD, rightD] = splitCubic(from, first, second, to);
    return `<g class="mm-dna mm-join" data-key="join:${escape(join.key)}" aria-hidden="true"${opacity}>${half(leftD, fromColor)}${half(rightD, toColor)}</g>`;
  }
  const d = `M${round(from.x)} ${round(from.y)}C${round(first.x)} ${round(first.y)} ${round(second.x)} ${round(second.y)} ${round(to.x)} ${round(to.y)}`;
  return `<g class="mm-dna mm-join" data-key="join:${escape(join.key)}" aria-hidden="true"${opacity}>`
    + `<g class="mm-dna__front"><path class="mm-dna__tube" d="${d}"/><path class="mm-dna__shine" d="${d}"/></g></g>`;
}

/**
 * Content of the two nucleic layers for a frame: a settled step (`geometryFrame(scene)`) or an instant
 * of a transition (ADR 0001). The viewer's animator redraws only these, on the elements already there.
 */
export function nucleicLayerMarkup(frame: GeometryFrame, idPrefix = 'mm', options: { junctionMarks?: boolean } = {}): { acids: string; pairings: string; joins: string } {
  const prefix = escape(idPrefix);
  return {
    acids: frame.nucleicAcids.map(acid => `<g class="mm-dna" data-key="acid:${escape(acid.id)}"${dnaColorStyle(acid.color)} aria-hidden="true">${helix(acid, frame.width, prefix, options.junctionMarks ?? true)}</g>`).join(''),
    pairings: frame.pairings.map(pairing => pairedStrands(frame, pairing)).join(''),
    joins: (frame.joins ?? []).map(join => joinLink(frame, join)).join(''),
  };
}

// ---- Nucleic acids ----

/** Half-width of the gap drawn at a free strand end, in px. */
const FREE_END = 7;

function helix(acid: SceneNucleicAcid, width: number, prefix: string, junctionMarks = true): string {
  const { wavelength } = HELIX;
  const k = (2 * Math.PI) / wavelength;
  const phaseX = helixPhase(acid, width);
  // After an excision the molecule is shorter and ends inside the canvas (ADR 0002 §4.2). A stretch that
  // is still closing, in a frame of a transition, is drawn narrower and fading (§5).
  const extent = acid.excised && coordinateMapOf(acid, width).extent;
  const outside = (x: number) => extent !== undefined && (x <= extent.x0 || x >= extent.x1);
  const closing = (acid.excised ?? []).filter(stretch => (stretch.share ?? 0) > 0 && stretch.x1 > stretch.x0);
  const closingAt = (x: number) => closing.length ? closing.findIndex(stretch => x > stretch.x0 && x < stretch.x1) : -1;
  const fading = closing.map(() => ({ back: [] as string[], front: [] as string[], rungs: [] as string[], nascentBack: [] as string[], nascentFront: [] as string[] }));
  // Boundaries a join claims (ADR 0004 §5.4): on that strand the row's backbone is not drawn through. Each
  // stretch stops an inset short, and a link takes over from there.
  const joined = acid.joined ?? [];
  const joinedAt = (strand: 0 | 1, x: number, reach: number = JOIN.inset) => joined.some(item => strandIndex(item.strand) === strand && Math.abs(item.x - x) < reach);
  const theta = (x: number) => k * (x - phaseX);
  const strandY = (strand: 0 | 1, x: number) => helixY(acid, strand, x, width);
  const strandState = Boolean(acid.missing || acid.open);
  const isFront = (strand: 0 | 1, x: number) => (strand === 0 ? 1 : -1) * Math.sin(theta(x)) >= 0 || (strandState && relaxedAt(acid, strand, x));

  // Strand state on a single broken strand at the site (resected, re-synthesised) already shows the real
  // discontinuity there, so the lesion's fixed-width gap is not drawn on top of it. A DSB keeps its gap:
  // its two fragments stay apart whatever their overhangs.
  // A stretch drawn beside another molecule is not drawn here, nor its newly synthesised part.
  const away = (strand: 0 | 1, x: number) => (acid.away ?? []).some(range => strandIndex(range.strand) === strand && x > range.x0 && x < range.x1);
  const touched = (strand: 0 | 1, x: number) => [...acid.missing ?? [], ...acid.nascent ?? []]
    .some(range => strandIndex(range.strand) === strand && x >= range.x0 - 1 && x <= range.x1 + 1);
  // A strand synthesised across a double-strand break runs through it: that strand has no gap there.
  const ranges = (list: SceneNucleicAcid['missing'], strand: 0 | 1) => (list ?? []).filter(range => strandIndex(range.strand) === strand);
  const bridges = (strand: 0 | 1, x: number) => ranges(acid.nascent, strand).some(range => Math.abs(range.x0 - x) < .5 || Math.abs(range.x1 - x) < .5)
    && !ranges(acid.missing, strand).some(range => Math.abs(range.x0 - x) < .5 || Math.abs(range.x1 - x) < .5);
  // Where synthesis stopped inside an unwound region, the new strand's 3′ end is free: it is paired with
  // nothing there, so it is drawn as an end. Once annealed it reads as continuous again (RFC 0004 §5).
  const freeEnds = freeStrandEnds(acid, width);
  const gaps: [0 | 1, number, number][] = freeEnds.map(([strand, x]) => [strand, x - FREE_END, x + FREE_END]);
  for (const site of acid.sites) {
    // At a joined boundary the backbone already stops either side, and a break there is of the link (§5.6).
    const strands = (site.lesionStrands ?? ['top']).map(strandIndex).filter(strand => !joinedAt(strand, site.x, .5))
      .filter(strand => site.lesion === 'double-strand-break' ? !bridges(strand, site.x) : !touched(strand, site.x));
    if (site.lesion === 'single-strand-break') for (const strand of strands) gaps.push([strand, site.x - 12, site.x + 12]);
    if (site.lesion === 'nick') for (const strand of strands) gaps.push([strand, site.x - 3, site.x + 3]);
    if (site.lesion === 'double-strand-break') for (const strand of strands) gaps.push([strand, site.x - 15, site.x + 15]);
  }
  // A strand that is absent up to an end of the molecule is absent past it too: the helix is traced a
  // little beyond both ends, and without this the rounded tip of that overshoot shows at the canvas edge.
  const [firstX, lastX] = extent ? [extent.x0, extent.x1] : [0, width];
  for (const range of [...acid.missing ?? [], ...acid.away ?? []]) gaps.push([strandIndex(range.strand), range.x0 <= firstX ? -Infinity : range.x0, range.x1 >= lastX ? Infinity : range.x1]);
  const beyond: [0 | 1, number, number][] = extent ? ([0, 1] as const).flatMap((strand): [0 | 1, number, number][] => [[strand, -Infinity, extent.x0], [strand, extent.x1, Infinity]]) : [];
  gaps.push(...beyond);
  for (const item of joined) gaps.push([strandIndex(item.strand), item.x <= firstX ? -Infinity : item.x - JOIN.inset, item.x >= lastX ? Infinity : item.x + JOIN.inset]);
  // Polarity is labelled where it tells the story: the molecule's ends, resected ends and the two sides
  // of a DSB. A nick or SSB keeps its strand continuous for labelling, so no 5′/3′ crowds the lesion.
  const polarityCuts: [0 | 1, number, number][] = [
    ...acid.sites.filter(site => site.lesion === 'double-strand-break').flatMap(site => ([0, 1] as const).filter(strand => !bridges(strand, site.x)).map((strand): [0 | 1, number, number] => [strand, site.x - 15, site.x + 15])),
    ...freeEnds.map(([strand, x]): [0 | 1, number, number] => [strand, x - FREE_END, x + FREE_END]),
    ...[...acid.missing ?? [], ...acid.away ?? []].map((range): [0 | 1, number, number] => [strandIndex(range.strand), range.x0, range.x1]),
    ...beyond,
    ...joined.map((item): [0 | 1, number, number] => [strandIndex(item.strand), item.x <= firstX ? 0 : item.x - JOIN.inset, item.x >= lastX ? width : item.x + JOIN.inset]),
  ];
  // A strand that leaves for another molecule does not end there, so those edges carry no label.
  // Nor does a strand that a link or pairing loop continues. Its end is one only while that bond is broken
  // or unbonded (asymmetric flap), and then the label is the one covalent polarity gives it (ADR 0004 §5.7, ADR 0005 D4).
  const continuing = [
    ...(acid.away ?? []).flatMap((range): [0 | 1, number][] => [
      ...(range.continues[0] || range.joined?.[0] || range.looped?.[0] ? [[strandIndex(range.strand), range.x0] as [0 | 1, number]] : []),
      ...(range.continues[1] || range.joined?.[1] || range.looped?.[1] ? [[strandIndex(range.strand), range.x1] as [0 | 1, number]] : []),
    ]),
    ...joined.flatMap((item): [0 | 1, number][] => [
      ...(item.exposed[0] ? [] : [[strandIndex(item.strand), item.x - JOIN.inset] as [0 | 1, number]]),
      ...(item.exposed[1] ? [] : [[strandIndex(item.strand), item.x + JOIN.inset] as [0 | 1, number]]),
    ]),
  ];
  const inGap = (strand: 0 | 1, x: number) => gaps.some(([s, from, to]) => s === strand && x > from && x < to);
  // Base pairs need both strands, paired: none across a gap in either strand or inside a bubble.
  const unpaired = (x: number) => (strandState || acid.away) && (strandMissingAt(acid, 0, x) || strandMissingAt(acid, 1, x) || (acid.open ?? []).some(range => x > range.x0 && x < range.x1));

  const segments = { back: [] as string[], front: [] as string[] };
  for (const strand of [0, 1] as const) {
    let current: string[] = [];
    let currentFront = isFront(strand, -20);
    let currentClosing = closingAt(-20);
    const flush = () => { if (current.length > 1) (currentClosing < 0 ? segments : fading[currentClosing]!)[currentFront ? 'front' : 'back'].push(`M${current.join('L')}`); current = []; };
    for (let x = -20; x <= width + 20; x += 3) {
      const front = isFront(strand, x);
      const stretch = closingAt(x);
      if (inGap(strand, x)) { flush(); currentFront = front; currentClosing = stretch; continue; }
      if (front !== currentFront || stretch !== currentClosing) {
        current.push(`${round(x)} ${round(strandY(strand, x))}`);
        flush();
        currentFront = front;
        currentClosing = stretch;
      }
      current.push(`${round(x)} ${round(strandY(strand, x))}`);
    }
    flush();
  }

  const rungs: string[] = [];
  const damaged: string[] = [];
  const lesionSites = new Map(acid.sites.filter(site => site.lesion).map(site => [Math.round(site.x), site.lesion!]));
  const spacing = 18;
  for (let x = phaseX - Math.ceil((phaseX + 20) / spacing) * spacing; x <= width + 20; x += spacing) {
    const y0 = strandY(0, x);
    const y1 = strandY(1, x);
    if (Math.abs(y0 - y1) < 5 || unpaired(x) || outside(x) || joinedAt(0, x) || joinedAt(1, x)) continue;
    const lesion = lesionSites.get(Math.round(x));
    if (lesion === 'abasic-site' || lesion === 'single-strand-break' || lesion === 'double-strand-break') continue;
    const path = `M${round(x)} ${round(y0)}L${round(x)} ${round(y1)}`;
    const stretch = closingAt(x);
    (stretch >= 0 ? fading[stretch]!.rungs : lesion === 'base-damage' || lesion === 'adduct' ? damaged : rungs).push(path);
  }

  const markers = acid.sites.filter(site => site.lesion)
    .map(site => lesionMarker(site.lesion!, site.x, strandY(strandIndex(site.lesionStrands?.[0] ?? 'top'), site.x), prefix)).join('');
  // Newly synthesised nucleotides are traced over their backbone, in front or behind like the backbone.
  const nascent = { back: [] as string[], front: [] as string[] };
  for (const range of acid.nascent ?? []) {
    const strand = strandIndex(range.strand);
    if (away(strand, (range.x0 + range.x1) / 2)) continue;
    // Stop short of a free end, so the end shows.
    const free = (x: number) => freeEnds.some(([s, end]) => s === strand && Math.abs(end - x) < .5);
    const [start, stop] = [range.x0 + (free(range.x0) ? FREE_END : 0), range.x1 - (free(range.x1) ? FREE_END : 0)];
    let current: string[] = [];
    let currentFront = isFront(strand, start);
    let currentClosing = closingAt(start + 1);
    const flush = () => {
      if (current.length > 1) (currentClosing < 0 ? nascent[currentFront ? 'front' : 'back'] : fading[currentClosing]![currentFront ? 'nascentFront' : 'nascentBack']).push(`M${current.join('L')}`);
      current = [];
    };
    for (let x = start; ; x = Math.min(x + 3, stop)) {
      const front = isFront(strand, x);
      const stretch = closing.length ? closingAt(x) : currentClosing;
      current.push(`${round(x)} ${round(strandY(strand, x))}`);
      if (front !== currentFront || stretch !== currentClosing) { flush(); current.push(`${round(x)} ${round(strandY(strand, x))}`); currentFront = front; currentClosing = stretch; }
      if (x >= stop) break;
    }
    flush();
  }
  const nascentPath = (layer: 'back' | 'front', paths: string[] = nascent[layer]) => paths.length ? `<path class="mm-dna__nascent mm-dna__nascent--${layer}" d="${paths.join('')}"/>` : '';
  // What is still closing, drawn with the same classes inside one fading group per stretch.
  const closingMarkup = closing.map((stretch, index) => {
    const part = fading[index]!;
    return `<g class="mm-dna__closing" opacity="${round(stretch.share!)}"><g class="mm-dna__back"><path d="${part.back.join('')}"/></g>`
      + nascentPath('back', part.nascentBack)
      + (part.rungs.length ? `<path class="mm-dna__rungs" d="${part.rungs.join('')}"/>` : '')
      + `<g class="mm-dna__front"><path class="mm-dna__tube" d="${part.front.join('')}"/><path class="mm-dna__shine" d="${part.front.join('')}"/></g>`
      + nascentPath('front', part.nascentFront) + '</g>';
  }).join('');
  // The junction mark (ADR 0002 §4.3): a tick across each strand where an excised interval was. It is
  // derived from `excised` alone, styled inline so no stylesheet changes, and unlike any lesion or actor.
  // A break at the junction is drawn as a break and replaces it.
  const isBreak = (lesion: LesionType | undefined) => lesion === 'single-strand-break' || lesion === 'double-strand-break' || lesion === 'nick';
  // While a join fades (ADR 0004 §6) the continuation it replaces is still drawn through the boundary, at the
  // complementary opacity. Nothing moves: a transition shows a change of connectivity, not a path.
  const continuations = joined.filter(item => item.share !== undefined).map(item => {
    const strand = strandIndex(item.strand);
    const [from, to] = [item.x - JOIN.inset, item.x + JOIN.inset];
    if (strandMissingAt(acid, strand, from - .5) || strandMissingAt(acid, strand, to + .5) || outside(from) || outside(to)) return '';
    const points: string[] = [];
    for (let x = from; ; x = Math.min(x + 3, to)) { points.push(`${round(x)} ${round(strandY(strand, x))}`); if (x >= to) break; }
    const d = `M${points.join('L')}`;
    return `<g class="mm-dna__continuation" opacity="${fade(1 - item.share!)}"><g class="mm-dna__front"><path class="mm-dna__tube" d="${d}"/><path class="mm-dna__shine" d="${d}"/></g></g>`;
  }).join('');
  const junctions = junctionMarks ? (acid.excised ?? []).flatMap(stretch => {
    const x = (stretch.x0 + stretch.x1) / 2;
    if (acid.sites.some(site => isBreak(site.lesion) && site.x >= stretch.x0 - .5 && site.x <= stretch.x1 + .5)) return [];
    const ticks = ([0, 1] as const).filter(strand => !strandMissingAt(acid, strand, x)).map(strand => `M${round(x)} ${round(strandY(strand, x) - 10)}V${round(strandY(strand, x) + 10)}`);
    return ticks.length ? [`<path class="mm-dna__junction" d="${ticks.join('')}" fill="none" stroke="var(--mm-muted)" stroke-width="1.5" stroke-linecap="round" opacity="${round(1 - (stretch.share ?? 0))}"/>`] : [];
  }).join('') : '';
  return `<g class="mm-dna__back"><path d="${segments.back.join('')}"/></g>`
    + nascentPath('back')
    + `<path class="mm-dna__rungs" d="${rungs.join('')}"/>`
    + (damaged.length ? `<path class="mm-dna__rungs mm-dna__rungs--damaged" d="${damaged.join('')}"/>` : '')
    + `<g class="mm-dna__front"><path class="mm-dna__tube" d="${segments.front.join('')}"/><path class="mm-dna__shine" d="${segments.front.join('')}"/></g>`
    + nascentPath('front') + closingMarkup + continuations + junctions + markers + (acid.polarity ? polarityLabels(acid, width, polarityCuts, continuing) : '');
}

/**
 * 5′/3′ at both ends of every strand fragment. Top runs 5′→3′ left to right and bottom the other way,
 * so a fragment of top reads 5′ … 3′ and a fragment of bottom 3′ … 5′. Fragments are delimited by
 * `cuts` (DSBs and missing nucleotides), so overhang ends are labelled too.
 */
function polarityLabels(acid: SceneNucleicAcid, width: number, cuts: [0 | 1, number, number][], continuing: [0 | 1, number][] = []): string {
  const goesOn = (strand: 0 | 1, x: number) => continuing.some(([s, edge]) => s === strand && Math.abs(edge - x) < .5);
  const edge = 14;
  const labels: string[] = [];
  for (const strand of [0, 1] as const) {
    const strandCuts = cuts.filter(([s]) => s === strand).map(([, from, to]) => [Math.max(0, from), Math.min(width, to)] as const).filter(([from, to]) => to > from).sort((a, b) => a[0] - b[0]);
    const fragments: [number, number][] = [];
    let start = 0;
    for (const [from, to] of strandCuts) { if (from > start) fragments.push([start, from]); start = Math.max(start, to); }
    if (start < width) fragments.push([start, width]);
    // One lane per strand, outside the helix envelope, so the two strands' labels never collide.
    const lane = acid.y + (strand === 0 ? -(HELIX.amplitude + 16) : HELIX.amplitude + 24);
    for (const [from, to] of fragments) {
      const left = from === 0 ? edge : from + 7; const right = to === width ? width - edge : to - 7;
      if (right - left < 18) continue;
      const [leftEnd, rightEnd] = strand === 0 ? ['5′', '3′'] : ['3′', '5′'];
      if (!goesOn(strand, from)) labels.push(`<text class="mm-dna__polarity" x="${round(left)}" y="${round(lane)}">${leftEnd}</text>`);
      if (!goesOn(strand, to)) labels.push(`<text class="mm-dna__polarity" x="${round(right)}" y="${round(lane)}">${rightEnd}</text>`);
    }
  }
  return `<g class="mm-dna__polarities" data-acid="${escape(acid.id)}">${labels.join('')}</g>`;
}

function lesionMarker(lesion: LesionType, x: number, y: number, prefix: string): string {
  const glow = (radius: number) => `<ellipse class="mm-lesion__glow" cx="${round(x)}" cy="${round(y)}" rx="${radius * 1.4}" ry="${radius}" fill="url(#${prefix}-alert)"/>`;
  const at = `data-lesion="${lesion}"`;
  switch (lesion) {
    case 'base-damage':
    case 'adduct':
      return `<g class="mm-lesion" ${at}>${glow(18)}<circle class="mm-lesion__dot" cx="${round(x)}" cy="${round(y + 13)}" r="6"/></g>`;
    case 'abasic-site':
      return `<g class="mm-lesion" ${at}>${glow(14)}<circle class="mm-lesion__ring" cx="${round(x)}" cy="${round(y + 13)}" r="5.5"/></g>`;
    case 'nick':
      return `<g class="mm-lesion" ${at}>${glow(10)}<circle class="mm-lesion__dot" cx="${round(x)}" cy="${round(y)}" r="3"/></g>`;
    case 'single-strand-break':
      return `<g class="mm-lesion" ${at}>${glow(26)}<circle class="mm-lesion__dot" cx="${round(x - 12)}" cy="${round(y)}" r="4.5"/><circle class="mm-lesion__dot" cx="${round(x + 12)}" cy="${round(y)}" r="4.5"/></g>`;
    case 'double-strand-break':
      return `<g class="mm-lesion" ${at}>${glow(40)}</g>`;
  }
}

// ---- Actors ----

function actorGroup(actor: SceneActor, gradient: string, halo: string, prefix: string, selected: boolean, inert: boolean, groupIdentical = false): string {
  // Small molecules stay ball-and-stick; proteins and complexes share the catalog's unified surface.
  let shape: string;
  const topology = actor.type === 'molecule' ? moleculeTopology(actor.molecule) : undefined;
  if (topology) {
    // A declared molecule is drawn with the catalog's topology glyph; an invisible outline group keeps the
    // selection/focus hooks, sized from the same atoms the layout uses for contact.
    const atoms = actorParticles(actor.actor, actor.type, actor.radius, actor.molecule);
    shape = `<g class="mm-shape__outline mm-shape__outline--molecule">${atoms.map(a => `<circle cx="${round(a.x)}" cy="${round(a.y)}" r="${round(a.r + 1.6)}"/>`).join('')}</g>`
      + renderSmallMoleculePrimitive({ visualSeed: actor.actor, topology, scale: MOLECULE_ACTOR_SCALE, fill: actor.color });
  } else if (actor.type === 'molecule') {
    const atoms = moleculeAtoms(hashString(actor.actor), actor.radius);
    const circles = (grow: number) => atoms.map(s => `<circle cx="${round(s.x)}" cy="${round(s.y)}" r="${round(s.r + grow)}"/>`).join('');
    shape = `<path class="mm-bonds" d="M${atoms.map(s => `${round(s.x)} ${round(s.y)}`).join('L')}"/><g class="mm-shape__outline">${circles(1.6)}</g><g class="mm-shape__body" fill="url(#${gradient})">${circles(0)}</g>`;
  } else {
    shape = actor.visual
      ? renderProteinVisualSurface(actor.actor, actor.radius, actor.type === 'complex' ? 32 : 28, actor.color, actor.visual)
      : renderProteinSurface(actorParticles(actor.actor, actor.type, actor.radius, actor.molecule, undefined, actor.membrane), actor.color, actor.radius);
  }
  const glow = actor.activity === 'active' && !actor.ghost ? `<circle class="mm-halo" r="${actor.radius + 18}" fill="url(#${halo})"/>` : '';
  const inhibition = actor.activity === 'inhibited' ? renderProteinInhibition(actorParticles(actor.actor, actor.type, actor.radius, actor.molecule, actor.visual, actor.membrane), actor.radius) : '';
  const chain = actor.chain ? renderChain(actor) : '';
  // Tags are placed by the layout on the surface; the remaining badges keep their usual fan.
  const tagged = new Set((actor.tags ?? []).map(tag => tag.id));
  const tags = (actor.tags ?? []).map(tag => `<g class="mm-modification mm-modification--tag" data-site="${escape(tag.site ?? '')}" transform="translate(${round(tag.x)} ${round(tag.y)})"><circle r="${round(tag.r)}" fill="${escape(tag.fill)}"/><text y="3">${escape(tag.label)}</text></g>`).join('');
  const badges = tags + actor.badges.filter(badge => !tagged.has(badge.id)).map((badge, index) => {
    const angle = -2.4 + index * .5;
    const x = round(Math.cos(angle) * actor.radius * .95);
    const y = round(Math.sin(angle) * actor.radius * .95);
    const kind = badge.kind.toLowerCase() as ModificationVisualKind;
    if (['phosphorylation', 'acetylation', 'methylation', 'ubiquitination', 'sumoylation', 'glycosylation', 'parylation'].includes(kind)) {
      return renderModificationPrimitive({ kind }, { x, y });
    }
    return `<g class="mm-badge"><circle cx="${x}" cy="${y}" r="9"/><text x="${x}" y="${y + 3.5}" text-anchor="middle">${escape(badge.label)}</text></g>`;
  }).join('');
  const classes = ['mm-actor', `mm-actor--${actor.type}`, actor.ghost && 'mm-actor--ghost', actor.activity && `mm-actor--${actor.activity}`].filter(Boolean).join(' ');
  const scale = actor.ghost ? ' scale(.62)' : '';
  const interactive = actor.ghost || inert
    ? 'aria-hidden="true"'
    : `role="button" tabindex="${groupIdentical && actor.identical && !actor.identical.first ? -1 : 0}" aria-pressed="${selected}" aria-label="${escape([actor.label, actor.activity, groupIdentical && actor.identical?.first && `${actor.identical.size} identical copies`].filter(Boolean).join(', '))}"`;
  return `<g class="${classes}" data-key="actor:${escape(actor.id)}" data-actor="${escape(actor.id)}"${actor.activity ? ` data-activity="${actor.activity}"` : ''} ${interactive} style="transform:translate(${round(actor.x)}px,${round(actor.y)}px)${scale};--mm-actor:${escape(actor.color)}">`
    + `<g class="mm-actor__inner"${actor.ghost ? ` filter="url(#${prefix}-blur)"` : ''}>${glow}${chain}${actor.mirrored ? `<g transform="scale(-1 1)">${inhibition}${shape}</g>` : inhibition + shape}${badges}</g></g>`;
}

/** Resolved repeated markers, or the byte-identical legacy bead path. */
function renderChain(actor: SceneActor): string {
  const repeated = actorRepeatedMarker(actor);
  if (repeated) return renderRepeatedMarker(repeated);
  const { beads, links } = chainGeometry(actor.radius, actor.chain!.angle, actor.chain!.length, chainBase(actor));
  const path = links.map(([from, to]) => `M${round(from.x)} ${round(from.y)}L${round(to.x)} ${round(to.y)}`).join('');
  return `<g class="mm-chain"><path d="${path}"/>${beads.map(bead => `<circle cx="${round(bead.x)}" cy="${round(bead.y)}" r="${bead.r}" style="--i:${bead.index}"/>`).join('')}</g>`;
}

// ---- Membranes ----

/**
 * The shared bilayer across the canvas, named after the membrane compartment the scene is at, with the
 * compartment on each side named at the left edge. Keyed by that compartment: when the scene moves to
 * another membrane the group is replaced, not moved. It is a change of context.
 */
function membraneLayer(membrane: SceneMembrane, scene: SvgScene): string {
  const names = areaLabels(scene).filter(label => label.role !== 'region')
    .map(label => `<text class="mm-region${label.role === 'membrane' ? ' mm-region--membrane' : ''}" x="${label.x}" y="${round(label.y)}">${escape(label.text)}</text>`).join('');
  return `<g class="mm-membrane" data-key="membrane:${escape(membrane.id)}">${renderMembranePrimitive({ x: 0, y: membrane.y, length: scene.width })}${names}</g>`;
}

/** A compartment as a delimited region: a boundary across the canvas with the compartment named inside it. */
function regionLayer(region: SceneRegion, scene: SvgScene): string {
  const [w, top, rise] = [scene.width, region.y, 14];
  // A shallow arc, so it reads as the edge of something large rather than as a line across the figure.
  const boundary = `M0 ${round(top + rise)}Q${round(w / 2)} ${round(top - rise)} ${w} ${round(top + rise)}`;
  return `<g class="mm-region-area mm-region-area--${escape(region.kind)}" data-key="region:${escape(region.id)}">`
    + `<path class="mm-region-area__fill" d="${boundary}V${scene.height}H0Z"/><path class="mm-region-area__edge" d="${boundary}"/>`
    + areaLabels(scene).filter(label => label.role === 'region' && label.text === region.label).map(label => `<text class="mm-region" x="${label.x}" y="${round(label.y)}">${escape(label.text)}</text>`).join('') + '</g>';
}

// ---- Labels ----

/** Pill label with a thin leader ending in a small arrowhead: the geometry the layout placed, relative to the actor. */
function pill(label: ReturnType<typeof labelGeometry>, text: string): string {
  const { y, width, left, start, mid, end } = label;
  return `<path class="mm-leader" d="M${round(start.x)} ${round(start.y)}Q${round(mid.x)} ${round(mid.y)} ${round(end.x)} ${round(end.y)}"/>${arrowhead(mid.x, mid.y, end.x, end.y)}`
    + `<rect class="mm-pill" x="${round(left)}" y="${round(y - 14)}" width="${round(width)}" height="28" rx="14"/>`
    + `<text class="mm-pill__text" x="${round(left + width / 2)}" y="${round(y + 5)}" text-anchor="middle">${escape(text)}</text>`;
}

function arrowhead(fromX: number, fromY: number, x: number, y: number): string {
  const angle = Math.atan2(y - fromY, x - fromX);
  const wing = (offset: number) => `${round(x - Math.cos(angle + offset) * 6)} ${round(y - Math.sin(angle + offset) * 6)}`;
  return `<path class="mm-leader mm-leader--head" d="M${wing(.5)}L${round(x)} ${round(y)}L${wing(-.5)}"/>`;
}

/** Plain text callout (no pill) with a straight leader; used for DNA features. */
function callout(x: number, y: number, tx: number, ty: number, text: string, anchor: 'start' | 'end' = 'start'): string {
  const from = anchor === 'start' ? x - 4 : x + 4;
  return `<path class="mm-leader" d="M${from} ${y + 6}L${tx} ${ty}"/><text class="mm-callout" x="${x}" y="${y}"${anchor === 'end' ? ' text-anchor="end"' : ''}>${escape(text)}</text>`;
}

/** Lesion callout above the helix on whichever side is free of actors; below the helix otherwise. */
function lesionLabel(lesion: SvgScene['lesions'][number], actors: SceneActor[], canvas: number): string {
  const text = LESION_LABELS[lesion.type];
  const width = text.length * 7.4;
  // Chains count as obstacles too: a callout must not sit on top of the beads.
  const beads = actors.filter(actor => !actor.ghost && actor.chain).flatMap(actor => actorChainGeometry(actor).beads
    .map(bead => ({ x: actor.x + bead.x, y: actor.y + bead.y, radius: bead.r + 2, ghost: false })));
  // So do the callouts of actors: two labels must not lie on each other.
  const pills = actors.filter(actor => !actor.ghost && actor.group?.lead !== false).map(actor => labelBox(actor));
  const blocked = (x0: number, x1: number) => [...actors, ...beads].some(actor => !actor.ghost
    && actor.x + actor.radius > lesion.x + x0 && actor.x - actor.radius < lesion.x + x1
    && actor.y + actor.radius > lesion.y - 52 && actor.y - actor.radius < lesion.y - 20)
    || pills.some(([left, top, right, bottom]) => right > lesion.x + x0 && left < lesion.x + x1 && bottom > lesion.y - 48 && top < lesion.y - 26);
  // The text may be drawn up to half as large again (`--mm-text-scale`), so it is given that much room
  // inside the canvas: a side it would run off is not used, and below the molecule it is pulled back in.
  const room = width * 1.5 + 8;
  const fits = (from: number, to: number) => lesion.x + from >= 0 && lesion.x + to <= canvas;
  let markup: string;
  if (!blocked(84, 92 + width) && fits(92, 92 + room)) markup = callout(92, -34, 12, -6, text);
  else if (!blocked(-92 - width, -84) && fits(-92 - room, -92)) markup = callout(-92, -34, -12, -6, text, 'end');
  else markup = callout(Math.min(40, Math.max(-lesion.x + 8, canvas - room - lesion.x)), HELIX.amplitude * 2 + 44, 6, HELIX.amplitude * 2 + 4, text);
  return `<g class="mm-label mm-label--alert" data-key="lesion:${escape(lesion.target)}" style="transform:translate(${round(lesion.x)}px,${round(lesion.y)}px)" aria-hidden="true">${markup}</g>`;
}


function actorLabel(actor: SceneActor): string {
  const classes = ['mm-label', actor.ghost && 'mm-label--ghost'].filter(Boolean).join(' ');
  const scale = actor.ghost ? ' scale(.62)' : '';
  return `<g class="${classes}" data-key="label:${escape(actor.id)}" style="transform:translate(${round(actor.x)}px,${round(actor.y)}px)${scale};--mm-actor:${escape(actor.color)}" aria-hidden="true">${pill(labelGeometry(actor), calloutText(actor))}</g>`;
}

function chainLabel(actor: SceneActor): string {
  const { angle, label } = actor.chain!;
  const reach = actorChainReach(actor);
  const tip = { x: Math.cos(angle) * reach * .72, y: Math.sin(angle) * reach * .72 };
  const place = actor.chain!.callout ?? CHAIN_CALLOUT_PLACES[0]!;
  return `<g class="mm-label mm-label--chain" data-key="chain:${escape(actor.id)}" style="transform:translate(${round(actor.x)}px,${round(actor.y)}px)" aria-hidden="true">`
    + callout(round(tip.x + place.dx), round(tip.y + place.dy), round(tip.x + place.tx), round(tip.y + place.ty), `${label} chain`, place.anchor) + '</g>';
}

function annotationMarkup(annotation: SceneAnnotation): string {
  const lines = annotationLines(annotation.text);
  const left = annotation.x - annotation.width / 2;
  const top = annotation.y - annotation.height / 2;
  const leader = `<path class="mm-annotation__leader" d="M${round(annotation.leaderStart.x)} ${round(annotation.leaderStart.y)}Q${round(annotation.leaderMid.x)} ${round(annotation.leaderMid.y)} ${round(annotation.anchor.x)} ${round(annotation.anchor.y)}"/>`
    + `<circle class="mm-annotation__dot" cx="${round(annotation.anchor.x)}" cy="${round(annotation.anchor.y)}" r="3"/>`;
  const card = `<rect class="mm-annotation__box" x="${round(left)}" y="${round(top)}" width="${round(annotation.width)}" height="${round(annotation.height)}" rx="8"/>`;
  const text = lines.length === 1
    ? `<text class="mm-annotation__text" x="${round(annotation.x)}" y="${round(annotation.y + 4)}" text-anchor="middle">${escape(lines[0]!)}</text>`
    : `<text class="mm-annotation__text" x="${round(annotation.x)}" y="${round(top + 18)}" text-anchor="middle">${lines.map((line, i) => `<tspan x="${round(annotation.x)}"${i > 0 ? ' dy="15"' : ''}>${escape(line)}</tspan>`).join('')}</text>`;
  return `<g class="mm-annotation mm-annotation--${annotation.emphasis}" data-key="annotation:${escape(annotation.key)}" data-target="${escape(annotation.target)}" aria-hidden="true">${leader}${card}${text}</g>`;
}

// ---- Colours ----

function sphereGradient(id: string, color: string): string {
  const light = mix(color, '#ffffff', .55);
  const dark = mix(color, '#1b2340', .28);
  return `<radialGradient id="${id}" cx="36%" cy="30%" r="78%"><stop offset="0" style="stop-color:${light}"/><stop offset=".55" style="stop-color:${escape(color)}"/><stop offset="1" style="stop-color:${dark}"/></radialGradient>`;
}

function haloGradient(id: string, color: string): string {
  return `<radialGradient id="${id}"><stop offset=".55" style="stop-color:${escape(color)}" stop-opacity=".28"/><stop offset="1" style="stop-color:${escape(color)}" stop-opacity="0"/></radialGradient>`;
}

/** Theme tokens (`--mm-*`), light and dark. Hosts theme the figure through these; export resolves one. */
export const THEME_TOKENS = {
  light: '--mm-ink:#15213b;--mm-muted:#4f5d75;--mm-surface:#ffffff;--mm-canvas:#f5f7fb;--mm-line:#dfe4ee;--mm-alert:#e5484d;--mm-dna:#3f63c4;--mm-dna-back:#a9b9e4;--mm-dna-rung:#8ea3dc;--mm-dna-new:#e0607a;--mm-chain:#b44fb0;--mm-accent:#2563eb',
  dark: '--mm-ink:#e7ecf6;--mm-muted:#93a1b8;--mm-surface:#141b2b;--mm-canvas:#0e1422;--mm-line:#26314a;--mm-alert:#ff6b6b;--mm-dna:#7f9ef0;--mm-dna-back:#34457a;--mm-dna-rung:#4b61a3;--mm-dna-new:#f08aa0;--mm-chain:#d77ad3;--mm-accent:#6ea0ff',
} as const;

export const molecularMotionCss = `
.mm-svg{${THEME_TOKENS.light};display:block;width:100%;height:auto;overflow:visible;font-family:var(--mm-font,Inter,system-ui,sans-serif)}
:where([data-theme=dark],.mm-theme-dark) .mm-svg{${THEME_TOKENS.dark}}
@media(prefers-color-scheme:dark){:where(:root:not([data-theme=light])) .mm-svg{${THEME_TOKENS.dark}}}
.mm-dna__back path{fill:none;stroke:var(--mm-dna-back);stroke-width:${HELIX.backTube};stroke-linecap:round;stroke-linejoin:round}
.mm-dna__rungs{fill:none;stroke:var(--mm-dna-rung);stroke-width:4.2;stroke-linecap:round;opacity:.85}
.mm-dna__rungs--damaged{stroke:var(--mm-alert);opacity:1}
.mm-dna__tube{fill:none;stroke:var(--mm-dna);stroke-width:${HELIX.tube};stroke-linecap:round;stroke-linejoin:round}
.mm-dna__shine{fill:none;stroke:#fff;stroke-opacity:.3;stroke-width:3;stroke-linecap:round;transform:translateY(-2.5px)}
.mm-dna__nascent{fill:none;stroke:var(--mm-dna-new);stroke-width:${HELIX.tube - 3};stroke-linecap:round;stroke-linejoin:round}.mm-dna__nascent--back{stroke-width:${HELIX.backTube - 3};opacity:.55}
.mm-dna__polarity{fill:var(--mm-muted);font-size:calc(11px*var(--mm-text-scale,1));font-weight:700;text-anchor:middle}
.mm-footprint{fill:color-mix(in srgb,var(--mm-actor) 30%,transparent);stroke:color-mix(in srgb,var(--mm-actor) 70%,transparent);stroke-width:1.5;stroke-dasharray:4 3;transition:opacity .6s ease}
.mm-binding{transition:transform .8s cubic-bezier(.22,.7,.2,1),opacity .6s ease}.mm-binding--relation path{stroke:var(--mm-muted);opacity:.72}
.mm-lesion__glow{animation:mm-pulse 2.6s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
.mm-lesion__dot{fill:var(--mm-alert);stroke:var(--mm-surface);stroke-width:1.5}.mm-lesion__ring{fill:var(--mm-surface);stroke:var(--mm-alert);stroke-width:2}
.mm-actor,.mm-label{transition:transform .8s cubic-bezier(.22,.7,.2,1),opacity .6s ease,filter .6s ease}
.mm-layer[data-layer=acids]{transition:transform .8s cubic-bezier(.22,.7,.2,1)}
.mm-actor{cursor:pointer;outline:none}.mm-actor--ghost,.mm-label--ghost{opacity:.26;cursor:default;pointer-events:none}
.mm-actor--ghost{filter:blur(2.2px)}.mm-actor--ghost .mm-actor__inner{filter:none}
.mm-shape__outline,.mm-actor .mm-surface__outline{fill:color-mix(in srgb,var(--mm-actor) 62%,var(--mm-ink))}
.mm-shape__outline--molecule{fill:transparent}
.mm-actor--inactive .mm-actor__inner{opacity:.82}.mm-actor--inhibited .mm-shape__body,.mm-actor--inhibited .mm-actor__inner > .mm-surface,.mm-actor--inhibited .mm-actor__inner > g[transform="scale(-1 1)"] > .mm-surface{filter:saturate(.6);opacity:.88}.mm-actor--inhibited .mm-protein__structure{opacity:.65}
.mm-halo{animation:mm-breathe 3.2s ease-in-out infinite;transform-box:fill-box;transform-origin:center}

.mm-actor:focus-visible .mm-shape__outline,.mm-actor[aria-pressed=true] .mm-shape__outline,.mm-actor:focus-visible .mm-surface__outline,.mm-actor[aria-pressed=true] .mm-surface__outline{fill:var(--mm-accent)}
.mm-bonds{fill:none;stroke:color-mix(in srgb,var(--mm-actor) 70%,var(--mm-ink));stroke-width:3.5;stroke-linecap:round}
.mm-chain path{fill:none;stroke:var(--mm-chain);stroke-width:2.2;opacity:.7}.mm-chain circle{fill:var(--mm-chain);stroke:var(--mm-surface);stroke-width:1.2;animation:mm-bead .4s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--i) * 45ms);transform-box:fill-box;transform-origin:center}
.mm-badge circle{fill:var(--mm-surface);stroke:var(--mm-ink);stroke-width:1.2}.mm-badge text{fill:var(--mm-ink);font-size:9px;font-weight:700}
.mm-pill{fill:color-mix(in srgb,var(--mm-actor) 14%,var(--mm-surface));stroke:color-mix(in srgb,var(--mm-actor) 45%,var(--mm-surface));stroke-width:1}
.mm-pill__text{fill:color-mix(in srgb,var(--mm-actor) 55%,var(--mm-ink));font-size:14px;font-weight:650;letter-spacing:.01em}
.mm-leader{fill:none;stroke:var(--mm-muted);stroke-width:1.1;stroke-linecap:round;stroke-linejoin:round}.mm-label--alert .mm-leader{stroke:var(--mm-alert)}
.mm-callout{fill:var(--mm-ink);font-size:calc(13px*var(--mm-text-scale,1));font-weight:500}.mm-label--alert .mm-callout{fill:var(--mm-alert);font-weight:600}.mm-label--chain .mm-callout{fill:var(--mm-chain);font-size:calc(12px*var(--mm-text-scale,1))}
.mm-annotation{transition:opacity .6s ease}
.mm-annotation__leader{fill:none;stroke:var(--mm-muted);stroke-width:1.3;stroke-dasharray:3 2.5;stroke-linecap:round}
.mm-annotation__dot{fill:var(--mm-accent);stroke:var(--mm-surface);stroke-width:1.4}
.mm-annotation__box{fill:color-mix(in srgb,var(--mm-surface) 94%,var(--mm-accent));stroke:color-mix(in srgb,var(--mm-accent) 45%,var(--mm-line));stroke-width:1.2}
.mm-annotation__text{fill:var(--mm-ink);font-size:calc(12px*var(--mm-text-scale,1));font-weight:550}
.mm-annotation--alert .mm-annotation__leader{stroke:var(--mm-alert);stroke-dasharray:none}
.mm-annotation--alert .mm-annotation__dot{fill:var(--mm-alert)}
.mm-annotation--alert .mm-annotation__box{fill:color-mix(in srgb,var(--mm-alert) 11%,var(--mm-surface));stroke:color-mix(in srgb,var(--mm-alert) 62%,var(--mm-surface))}
.mm-annotation--alert .mm-annotation__text{fill:var(--mm-alert);font-weight:650}
.mm-svg--compact .mm-halo{display:none}
.mm-enter{opacity:0}.mm-exit{opacity:0!important;transition:opacity .45s ease}
@keyframes mm-pulse{50%{transform:scale(1.18);opacity:.75}}@keyframes mm-breathe{50%{transform:scale(1.06);opacity:.8}}@keyframes mm-bead{from{transform:scale(0);opacity:0}}
@media(prefers-reduced-motion:reduce){.mm-svg *{animation:none!important;transition:none!important}}
${primitiveCss}`;

/**
 * Rules for what only some scenes have: a membrane with its region labels, and surface tags. Kept apart
 * from `molecularMotionCss` so a file exported from any other scene carries exactly the stylesheet it did.
 */
export const membraneSceneCss = `.mm-region{fill:var(--mm-muted);font-size:calc(11px*var(--mm-text-scale,1));font-weight:600;letter-spacing:.08em;text-transform:uppercase}
.mm-region--membrane{fill:var(--mm-ink)}
.mm-region-area__fill{fill:var(--mm-accent);opacity:.07}.mm-region-area__edge{fill:none;stroke:var(--mm-muted);stroke-width:1.6;stroke-dasharray:7 6;opacity:.75}
.mm-modification--tag circle{stroke:#334155;stroke-width:1.1}.mm-modification--tag text{text-anchor:middle;fill:#17213b;font:700 8.5px Inter,system-ui}`;
/** Whether a scene draws anything `membraneSceneCss` styles. */
export const usesMembraneSceneCss = (scene: SvgScene) => scene.membranes.length > 0 || scene.regions.length > 0 || scene.actors.some(actor => actor.tags?.length);
