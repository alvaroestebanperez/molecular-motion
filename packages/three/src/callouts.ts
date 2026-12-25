/**
 * Where callouts go and how their arrows run, in screen pixels. Pure geometry: it knows circles, boxes
 * and points, never what they stand for. Everything visible of a body is given as circles.
 */
export interface P2 { x: number; y: number }
export interface Disc extends P2 { r: number; owner: string; faint?: boolean }
export interface Box extends P2 { w: number; h: number }
export interface Callout { owner: string; w: number; h: number; discs: Disc[]; /** No arrow: the label just sits beside its body. */ plain?: boolean; /** Where it was before, if it was shown. */ before?: P2 }
export interface Surroundings { discs: Disc[]; strands: P2[]; boxes: Box[]; width: number; height: number }

const MARGIN = 8;
const IDEAL = 34;
const overlap = (a: Box, b: Box, gap: number) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap;
const boxGap = (box: Box, p: P2) => Math.hypot(Math.max(0, Math.abs(p.x - box.x) - box.w / 2), Math.max(0, Math.abs(p.y - box.y) - box.h / 2));
function segmentGap(a: P2, b: P2, p: P2): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y]; const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
}
function crosses(a: P2, b: P2, c: P2, d: P2): boolean {
  const side = (p: P2, q: P2, r: P2) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
}

/** The circle an arrow from `box` points at: the nearest one. `current` is kept unless another is clearly nearer. */
export function aim(box: Box, discs: readonly Disc[], current = -1): number {
  const reach = (disc: Disc) => boxGap(box, disc) - disc.r;
  let best = 0; discs.forEach((disc, index) => { if (reach(disc) < reach(discs[best]!)) best = index; });
  return current >= 0 && current < discs.length && reach(discs[current]!) < reach(discs[best]!) + 14 ? current : best;
}

/** Where the arrow leaves its label: from a flat side, never from a rounded corner. */
export function exit(box: Box, to: P2): P2 {
  const flat = Math.max(0, box.w / 2 - box.h / 2); const [dx, dy] = [to.x - box.x, to.y - box.y];
  if (Math.abs(dy) <= box.h / 2 + 5) return { x: box.x + Math.sign(dx || 1) * box.w / 2, y: box.y };
  return { x: box.x + Math.max(-flat, Math.min(flat, dx * .8)), y: box.y + Math.sign(dy) * box.h / 2 };
}

export interface Arrow { line: string; head: string; from: P2; tip: P2 }
const n = (value: number) => value.toFixed(1);
/** An arrow from the label to the edge of `target`, arriving square to it. Undefined when the two already touch. */
export function arrow(box: Box, target: Disc, bowed: boolean): Arrow | undefined {
  const from = exit(box, target); const [dx, dy] = [target.x - from.x, target.y - from.y]; const length = Math.hypot(dx, dy);
  if (length - target.r < 9) return undefined;
  // The bend leaves the label along its own side and shrinks to nothing on short or upright arrows.
  const bow = bowed ? Math.min(16, length * .18) * Math.min(1, Math.abs(dx) / 40) * Math.min(1, Math.abs(dy) / 24) : 0;
  const sign = Math.sign(dx * dy) || 1;
  const control = { x: (from.x + target.x) / 2 - dy / length * bow * sign, y: (from.y + target.y) / 2 + dx / length * bow * sign };
  const back = Math.hypot(control.x - target.x, control.y - target.y) || 1; const u = { x: (control.x - target.x) / back, y: (control.y - target.y) / back };
  const tip = { x: target.x + u.x * (target.r + 1), y: target.y + u.y * (target.r + 1) };
  const size = Math.min(8, (length - target.r) * .45); const base = { x: tip.x + u.x * size, y: tip.y + u.y * size }; const half = size * .42;
  return {
    from, tip, line: `M${n(from.x)} ${n(from.y)}Q${n(control.x)} ${n(control.y)} ${n(base.x + u.x * -1)} ${n(base.y + u.y * -1)}`,
    head: `M${n(tip.x)} ${n(tip.y)}L${n(base.x - u.y * half)} ${n(base.y + u.x * half)}L${n(base.x + u.y * half)} ${n(base.y - u.x * half)}Z`,
  };
}

/**
 * What is wrong with a label at `box`, as a cost: 0 is a short clear arrow in open space. Nothing lowers a cost,
 * so once it reaches `limit` the rest is not worked out: what comes back is then only known to be no better.
 */
export function cost(label: Callout, box: Box, around: Surroundings, others: readonly { box: Box; from?: P2; tip?: P2 }[], limit = Infinity): number {
  let total = 0;
  if (box.x - box.w / 2 < MARGIN || box.x + box.w / 2 > around.width - MARGIN || box.y - box.h / 2 < MARGIN || box.y + box.h / 2 > around.height - MARGIN) total += 1000;
  if (label.before) total += Math.min(12, Math.hypot(box.x - label.before.x, box.y - label.before.y) * .04);
  for (const other of around.boxes) if (overlap(box, other, 4)) total += 70;
  for (const other of others) if (overlap(box, other.box, 7)) total += 120;
  if (total >= limit) return total;

  const target = label.plain ? undefined : label.discs[aim(box, label.discs)]; let from = box as P2; let tip = box as P2;
  if (target) {
    from = exit(box, target); const length = Math.hypot(target.x - from.x, target.y - from.y) || 1; const run = length - target.r;
    tip = { x: target.x + (from.x - target.x) / length * target.r, y: target.y + (from.y - target.y) / length * target.r };
    total += run < 14 ? 45 : Math.abs(run - IDEAL) * .22;
    // Above reads best, and straight sideways or upright arrows read worse than slanted ones.
    if (box.y > target.y) total += 4; if (Math.abs(target.y - from.y) < 8) total += 3;
    const along = (t: number) => ({ x: from.x + (tip.x - from.x) * t, y: from.y + (tip.y - from.y) * t });
    for (const other of around.boxes) if (segmentGap(from, tip, other) < other.h / 2 + 3) total += 25;
    for (const other of others) {
      if (other.from && other.tip) { if (crosses(from, tip, other.from, other.tip)) total += 90; for (const t of [.2, .5, .8]) if (boxGap(box, { x: other.from.x + (other.tip.x - other.from.x) * t, y: other.from.y + (other.tip.y - other.from.y) * t }) < 4) total += 40; }
      for (const t of [.2, .5, .8]) if (boxGap(other.box, along(t)) < 4) total += 40;
    }
    if (total >= limit) return total;
  }

  let lying = 0; for (const disc of around.discs) { const into = disc.r + 8 - boxGap(box, disc); if (into > 0) lying += disc.faint ? 2 : 14 + into; } total += Math.min(240, lying);
  if (total >= limit) return total;
  if (target) {
    const hit = new Set<string>(); let crowded = false;
    for (const disc of around.discs) {
      if (disc.faint || disc.owner === label.owner) continue;
      if (segmentGap(from, tip, disc) < disc.r + 4) hit.add(disc.owner);
      crowded ||= Math.hypot(disc.x - tip.x, disc.y - tip.y) < disc.r + 14;
    }
    // Next to where two bodies meet, an arrow could mean either.
    total += hit.size * 80 + (crowded ? 18 : 0); if (total >= limit) return total;
  }

  let on = 0; for (const p of around.strands) if (boxGap(box, p) < 8 && (on += 14) >= 70) break; total += Math.min(70, on);
  if (!target || total >= limit) return total;
  let over = 0; for (const p of around.strands) if (segmentGap(from, tip, p) < 6 && Math.hypot(p.x - tip.x, p.y - tip.y) > 13 && (over += 2) >= 16) break;
  return total + over;
}

/** Choose a place for every label. Two passes: the second lets early labels react to the later ones. */
export function place(labels: readonly Callout[], around: Surroundings): Box[] {
  const placed: (Box | undefined)[] = labels.map(() => undefined);
  const settled = (skip: number) => placed.flatMap((box, index) => {
    if (!box || index === skip) return [];
    const label = labels[index]!; if (label.plain) return [{ box }];
    const target = label.discs[aim(box, label.discs)]!; const from = exit(box, target); const length = Math.hypot(target.x - from.x, target.y - from.y) || 1;
    return [{ box, from, tip: { x: target.x + (from.x - target.x) / length * target.r, y: target.y + (from.y - target.y) / length * target.r } }];
  });
  for (let pass = 0; pass < 2; pass++) labels.forEach((label, index) => {
    const others = settled(index); const stride = Math.max(1, Math.ceil(label.discs.length / 12)); let best: { box: Box; cost: number } | undefined;
    const consider = (x: number, y: number) => {
      // A place just outside the frame is pulled back in rather than thrown away.
      const box = { x: Math.max(MARGIN + label.w / 2 + 1, Math.min(around.width - MARGIN - label.w / 2 - 1, x)), y: Math.max(MARGIN + label.h / 2 + 1, Math.min(around.height - MARGIN - label.h / 2 - 1, y)), w: label.w, h: label.h };
      const value = cost(label, box, around, others, best?.cost);
      if (!best || value < best.cost) best = { box, cost: value };
    };
    for (let i = 0; i < label.discs.length; i += stride) for (let a = 0; a < 20; a++) for (const gap of label.plain ? [8, 18] : [24, 38, 62, 95]) {
      const disc = label.discs[i]!; const [ux, uy] = [Math.cos(a * Math.PI / 10), Math.sin(a * Math.PI / 10)];
      consider(disc.x + ux * (disc.r + gap + label.w / 2), disc.y + uy * (disc.r + gap + label.h / 2));
    }
    if (label.before) consider(label.before.x, label.before.y);
    placed[index] = best?.box;
  });
  return placed.map((box, index) => box ?? { x: around.width / 2, y: around.height / 2, w: labels[index]!.w, h: labels[index]!.h });
}
