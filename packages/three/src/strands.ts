import { coordinateMapOf, freeStrandEnds, helixPhase, helixY, HELIX, JOIN, joinGeometry, pairingGeometry, pairingLoopGeometry, strandIndex, strandMissingAt, strandRelaxation } from '@molecular-motion/svg';
import type { FramePairingSegment, GeometryFrame, SceneNucleicAcid } from '@molecular-motion/svg';

/**
 * Nucleic acids in depth. The height of every strand is the SVG renderer's own (`helixY`); this file adds
 * the missing coordinate, so the drawn helix is a real, right-handed one with the same layout.
 */
export interface P3 { x: number; y: number; z: number }
export interface Run { points: P3[]; strand: 0 | 1; nascent: boolean[]; color?: string; endColor?: string }
export interface Slab { from: P3; to: P3; strand: 0 | 1; damaged?: boolean; nascent?: boolean; color?: string }
export interface EndLabel { x: number; y: number; text: string; edge?: -1 | 1 }
export interface NucleicGeometry { runs: Array<Run & { opacity?: number }>; slabs: Slab[]; ends: EndLabel[] }

/** Strands that leave the figure run on this far past it, so turning it never shows them stop. */
const OVERSCAN = 420;
/** Half the gap drawn at each kind of strand break. Wider than in SVG for a nick, which perspective would close. */
export const BREAK_HALF_GAP: Partial<Record<string, number>> = { nick: 5, 'single-strand-break': 12, 'double-strand-break': 15 };
const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

/** A point of the helix axis plus depth. The sign makes it right-handed, as B-DNA is. */
export function strandAt(acid: SceneNucleicAcid, strand: 0 | 1, x: number, width: number): P3 {
  const theta = 2 * Math.PI / HELIX.wavelength * (x - helixPhase(acid, width));
  return { x, y: helixY(acid, strand, x, width), z: (strand === 0 ? 1 : -1) * HELIX.amplitude * Math.sin(theta) * (1 - strandRelaxation(acid, strand, x, width).weight) };
}

function pairedRun(frame: GeometryFrame, segment: FramePairingSegment): { run: Run; slabs: Slab[]; ends: EndLabel[] } | undefined {
  const part = pairingGeometry(frame, segment, segment.travel);
  const own = frame.nucleicAcids.find(acid => acid.id === segment.traveller.acid); const other = frame.nucleicAcids.find(acid => acid.id === segment.host.acid);
  if (!part || !own || !other) return undefined;
  const strand = strandIndex(segment.traveller.strand); const partner = strandIndex(segment.host.strand);
  const stretch = own.away?.find(range => range.strand === segment.traveller.strand && range.from === segment.traveller.from && range.to === segment.traveller.to);
  const back = ([0, 1] as const).map(end => stretch?.joined?.[end] || stretch?.looped?.[end] ? 0 : stretch?.returns?.[end] ?? (stretch?.continues[end] ? 1 : 0));
  const last = part.points.length - 1; const ramp = Math.max(1, part.rampPoints);
  const place = coordinateMapOf(own, frame.width);
  const { from, to } = segment.traveller;
  const points = part.points.map((point, index) => {
    const home = strandAt(own, strand, place.place(from + (to - from) * index / last), frame.width).z;
    const beside = segment.travel * Math.min(1 - back[0]! * (1 - smooth(index / ramp)), 1 - back[1]! * (1 - smooth((last - index) / ramp)));
    // On its way over it passes in front of the strands it crosses, never through them.
    const over = Math.sin(Math.PI * Math.min(1, Math.max(0, beside))) * 17;
    return { ...point, z: home * (1 - beside) + over };
  });
  const fresh = (own.nascent ?? []).filter(range => range.strand === segment.traveller.strand);
  const nascent = points.map((_, index) => { const at = from + (to - from) * index / last; return fresh.some(range => at >= range.from && at <= range.to); });
  const slabs = part.rungs.flatMap(([a, b]): Slab[] => {
    const host = strandAt(other, partner, b.x, frame.width); const middle = { x: (a.x + host.x) / 2, y: (a.y + host.y) / 2, z: host.z / 2 };
    return [
      { from: { ...a, z: 0 }, to: middle, strand, ...(part.color && { color: part.color }) },
      { from: host, to: middle, strand: partner, ...(other.color && { color: other.color }) },
    ];
  });
  return { run: { points, strand, nascent, ...(part.color && { color: part.color }) }, slabs, ends: part.ends.map(end => ({ x: end.x, y: end.y, text: end.label })) };
}

/** Every strand, base pair and end label of `frame`. */
export function nucleicGeometry(frame: GeometryFrame): NucleicGeometry {
  const { width } = frame;
  const out: NucleicGeometry = { runs: [], slabs: [], ends: [] };
  for (const acid of frame.nucleicAcids) {
    const extent = acid.excised && coordinateMapOf(acid, width).extent;
    const [firstX, lastX] = extent ? [extent.x0, extent.x1] : [0, width];
    const joined = acid.joined ?? [];
    const own = (list: SceneNucleicAcid['missing'], strand: 0 | 1) => (list ?? []).filter(range => strandIndex(range.strand) === strand);
    const touches = (list: SceneNucleicAcid['missing'], strand: 0 | 1, x: number, slack: number) => own(list, strand).some(range => x >= range.x0 - slack && x <= range.x1 + slack);
    const isEdge = (list: SceneNucleicAcid['missing'], strand: 0 | 1, x: number) => own(list, strand).some(range => Math.abs(range.x0 - x) < .5 || Math.abs(range.x1 - x) < .5);
    const bridges = (strand: 0 | 1, x: number) => isEdge(acid.nascent, strand, x) && !isEdge(acid.missing, strand, x);
    const lesions = new Map(acid.sites.filter(site => site.lesion).map(site => [Math.round(site.x), site.lesion!]));
    const gaps: { strand: 0 | 1; x0: number; x1: number; labels: [boolean, boolean] }[] = [];
    for (const [strand, x] of freeStrandEnds(acid, width)) gaps.push({ strand, x0: x - 7, x1: x + 7, labels: [true, true] });
    for (const site of acid.sites) {
      const half = BREAK_HALF_GAP[site.lesion ?? ''];
      if (!half) continue;
      for (const strand of (site.lesionStrands ?? ['top']).map(strandIndex)) {
        if (joined.some(item => strandIndex(item.strand) === strand && Math.abs(item.x - site.x) < .5)) continue;
        const double = site.lesion === 'double-strand-break';
        if (double ? bridges(strand, site.x) : touches(acid.missing, strand, site.x, 1) || touches(acid.nascent, strand, site.x, 1)) continue;
        gaps.push({ strand, x0: site.x - half, x1: site.x + half, labels: [double, double] });
      }
    }
    for (const range of acid.missing ?? []) gaps.push({ strand: strandIndex(range.strand), x0: range.x0 <= firstX ? -Infinity : range.x0, x1: range.x1 >= lastX ? Infinity : range.x1, labels: [true, true] });
    for (const range of acid.away ?? []) gaps.push({ strand: strandIndex(range.strand), x0: range.x0 <= firstX ? -Infinity : range.x0, x1: range.x1 >= lastX ? Infinity : range.x1, labels: [!range.continues[0] && !range.joined?.[0] && !range.looped?.[0], !range.continues[1] && !range.joined?.[1] && !range.looped?.[1]] });
    for (const item of joined) gaps.push({ strand: strandIndex(item.strand), x0: item.x <= firstX ? -Infinity : item.x - JOIN.inset, x1: item.x >= lastX ? Infinity : item.x + JOIN.inset, labels: item.exposed });
    if (extent) for (const strand of [0, 1] as const) gaps.push({ strand, x0: -Infinity, x1: extent.x0, labels: [true, true] }, { strand, x0: extent.x1, x1: Infinity, labels: [true, true] });

    for (const strand of [0, 1] as const) {
      const cuts = gaps.filter(gap => gap.strand === strand).sort((a, b) => a.x0 - b.x0);
      let start = -OVERSCAN; let startLabel = true;
      const lane = acid.y + (strand === 0 ? -(HELIX.amplitude + 16) : HELIX.amplitude + 18);
      const emit = (from: number, to: number, endLabel: boolean) => {
        if (to - from < 1) return;
        const count = Math.max(2, Math.ceil((to - from) / 4));
        const xs = Array.from({ length: count + 1 }, (_, index) => from + (to - from) * index / count);
        out.runs.push({
          strand, points: xs.map(x => strandAt(acid, strand, x, width)),
          nascent: xs.map(x => own(acid.nascent, strand).some(range => x >= range.x0 && x <= range.x1)),
          ...(acid.color && { color: acid.color }),
        });
        if (!acid.polarity || to - from < 24) return;
        const [left, right] = strand === 0 ? ['5′', '3′'] : ['3′', '5′'];
        if (startLabel) out.ends.push(from <= -OVERSCAN ? { x: 14, y: lane, text: left!, edge: -1 } : { x: from + 7, y: lane, text: left! });
        if (endLabel) out.ends.push(to >= width + OVERSCAN ? { x: width - 14, y: lane, text: right!, edge: 1 } : { x: to - 7, y: lane, text: right! });
      };
      for (const cut of cuts) {
        if (cut.x0 > start) emit(start, cut.x0, cut.labels[0]);
        if (cut.x1 > start) { start = cut.x1; startLabel = cut.labels[1]; }
      }
      if (start < width + OVERSCAN) emit(start, width + OVERSCAN, true);
    }

    const phaseX = helixPhase(acid, width);
    const hosted = (strand: 0 | 1, x: number) => frame.pairings.some(pairing => pairing.segments.some(({ host }) => {
      if (host.acid !== acid.id || strandIndex(host.strand) !== strand) return false;
      const map = coordinateMapOf(acid, width); return x > map.place(host.from) && x < map.place(host.to);
    }));
    const present = (strand: 0 | 1, x: number) => !strandMissingAt(acid, strand, x) && !gaps.some(gap => gap.strand === strand && x > gap.x0 - 2 && x < gap.x1 + 2);
    for (let x = phaseX - Math.ceil((phaseX + OVERSCAN) / 18) * 18; x <= width + OVERSCAN; x += 18) {
      const lesion = lesions.get(Math.round(x));
      const [a, b] = [strandAt(acid, 0, x, width), strandAt(acid, 1, x, width)];
      const open = (acid.open ?? []).some(range => x > range.x0 && x < range.x1);
      const both = present(0, x) && present(1, x) && !open;
      const middle = { x, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
      for (const [strand, from] of [[0, a], [1, b]] as const) {
        if (!present(strand, x)) continue;
        const affected = lesion && (acid.sites.find(site => Math.round(site.x) === Math.round(x))?.lesionStrands ?? ['top']).some(id => strandIndex(id) === strand);
        if (affected && lesion === 'abasic-site' || !both && hosted(strand, x)) continue;
        // A base with no partner is a short stub: the strand is there, and nothing is paired with it.
        const to = both ? middle : { x, y: from.y + (strand === 0 ? 13 : -13), z: from.z };
        out.slabs.push({
          from, to, strand,
          ...(affected && (lesion === 'base-damage' || lesion === 'adduct') && { damaged: true }),
          nascent: own(acid.nascent, strand).some(range => x >= range.x0 && x <= range.x1),
          ...(acid.color && { color: acid.color }),
        });
      }
    }
  }
  for (const pairing of frame.pairings) {
    for (const segment of pairing.segments) {
      const part = pairedRun(frame, segment);
      if (part) { out.runs.push(part.run); out.slabs.push(...part.slabs); out.ends.push(...part.ends); }
    }
    for (const loop of pairing.loops ?? []) {
      const part = pairingLoopGeometry(frame, pairing.segments, loop);
      const segment = pairing.segments[loop.from];
      if (!part || !segment) continue;
      const last = part.points.length - 1;
      const points = part.points.map((point, index) => ({ ...point, z: Math.sin(Math.PI * index / Math.max(1, last)) * 14 }));
      const own = frame.nucleicAcids.find(acid => acid.id === segment.traveller.acid);
      const fresh = loop.span ? (own?.nascent ?? []).filter(range => range.strand === loop.span!.strand) : [];
      const nascent = points.map((_, index) => {
        if (!loop.span || !fresh.length) return false;
        const at = loop.span.from + (loop.span.to - loop.span.from) * index / Math.max(1, last);
        return fresh.some(range => at >= range.from && at <= range.to);
      });
      out.runs.push({ points, strand: strandIndex(segment.traveller.strand), nascent, ...(part.color && { color: part.color }) });
    }
  }
  for (const join of frame.joins ?? []) {
    const link = join.broken ? undefined : joinGeometry(frame, join);
    if (!link) continue;
    const z = (at: { x: number; y: number }) => { let best: P3 | undefined; for (const run of out.runs) for (const p of [run.points[0]!, run.points.at(-1)!]) if (Math.hypot(p.x - at.x, p.y - at.y) < 3) best = p; return best?.z ?? 0; };
    const [za, zb] = [z(link.from), z(link.to)]; const [c1, c2] = link.controls;
    const archZ = 12 + (link.lane ?? 0) * 6;
    const points = Array.from({ length: 25 }, (_, index) => {
      const t = index / 24; const u = 1 - t; const mix = (a: number, b: number, c: number, d: number) => u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d;
      return { x: mix(link.from.x, c1.x, c2.x, link.to.x), y: mix(link.from.y, c1.y, c2.y, link.to.y), z: za + (zb - za) * smooth(t) + Math.sin(Math.PI * t) * archZ };
    });
    const dual = link.fromColor !== link.toColor && Boolean(link.fromColor || link.toColor);
    out.runs.push({
      points, strand: strandIndex(join.from.strand), nascent: points.map(() => false),
      ...(link.fromColor && { color: link.fromColor }),
      ...(dual && { endColor: link.toColor }),
      ...(join.share !== undefined && { opacity: join.share }),
    });
  }
  return out;
}
