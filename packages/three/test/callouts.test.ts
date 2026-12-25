import { describe, expect, it } from 'vitest';
import { aim, arrow, place, type Callout, type Disc } from '../src/callouts';

const disc = (x: number, y: number, r: number, owner: string): Disc => ({ x, y, r, owner });
const label = (owner: string, discs: Disc[]): Callout => ({ owner, w: 70, h: 24, discs });
const open = { discs: [] as Disc[], strands: [], boxes: [], width: 700, height: 400 };

describe('callouts', () => {
  it('points at the nearest circle, and keeps to it until another is clearly nearer', () => {
    const box = { x: 100, y: 100, w: 60, h: 20 }; const discs = [disc(200, 100, 10, 'a'), disc(208, 104, 10, 'a'), disc(140, 100, 5, 'a')];
    expect(aim(box, discs)).toBe(2); expect(aim(box, discs.slice(0, 2), 1)).toBe(1); expect(aim(box, discs, 1)).toBe(2);
  });
  it('ends on the edge of its circle, and is left out when label and body touch', () => {
    const box = { x: 100, y: 60, w: 60, h: 20 }; const target = disc(180, 160, 30, 'a'); const { tip } = arrow(box, target, true)!;
    expect(Math.hypot(tip.x - target.x, tip.y - target.y)).toBeCloseTo(31, 5); expect(arrow(box, disc(100, 90, 18, 'a'), true)).toBeUndefined();
  });
  it('keeps labels inside, off the bodies and off each other', () => {
    const bodies = [disc(20, 60, 30, 'a'), disc(110, 60, 40, 'b'), disc(200, 70, 40, 'c')]; const boxes = place(bodies.map(body => label(body.owner, [body])), { ...open, discs: bodies });
    boxes.forEach((box, index) => {
      expect(box.x - box.w / 2).toBeGreaterThanOrEqual(8); expect(box.y - box.h / 2).toBeGreaterThanOrEqual(8);
      for (const body of bodies) expect(Math.hypot(Math.max(0, Math.abs(body.x - box.x) - box.w / 2), Math.max(0, Math.abs(body.y - box.y) - box.h / 2))).toBeGreaterThan(body.r);
      for (const other of boxes.slice(index + 1)) expect(Math.abs(box.x - other.x) >= box.w || Math.abs(box.y - other.y) >= box.h).toBe(true);
    });
  });
  it('does not point next to where two bodies meet', () => {
    const [own, other] = [disc(300, 200, 50, 'a'), disc(388, 200, 40, 'b')]; const [box] = place([label('a', [own])], { ...open, discs: [own, other] });
    const { tip } = arrow(box!, own, true)!; expect(Math.hypot(tip.x - other.x, tip.y - other.y)).toBeGreaterThan(other.r + 10);
  });
  it('stays where it was when that place is as good', () => {
    const body = disc(350, 200, 40, 'a'); const [first] = place([label('a', [body])], { ...open, discs: [body] });
    const [again] = place([{ ...label('a', [body]), before: { x: first!.x, y: first!.y } }], { ...open, discs: [body] }); expect(again).toEqual(first);
  });
});
