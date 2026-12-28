import { describe, expect, it } from 'vitest';
import { compileMechanism, type MechanismInput } from '@molecular-motion/core';
import { annotationLines, buildSvgScene, describeScene, exportSvg, renderSvg } from '../src';

function makeDoc(stepOverrides: Record<string, unknown> = {}): MechanismInput {
  return {
    schemaVersion: 8,
    mechanism: { id: 'focus-svg', name: 'Focus and annotations SVG test' },
    compartments: ['nucleus'],
    actors: [
      {
        id: 'dna',
        type: 'dna',
        label: 'DNA',
        compartment: 'nucleus',
        nucleic: { length: 100 },
        sites: [
          { id: 'nick', at: 25, strand: 'top', label: 'Nick' },
          { id: 'distal', at: 85, strand: 'top', label: 'Distal' },
        ],
      },
      {
        id: 'sensor',
        type: 'protein',
        label: 'Sensor',
        color: '#5aa9a0',
        compartment: 'nucleus',
        sites: [{ id: 'pocket', label: 'Active pocket' }],
      },
      {
        id: 'bystander',
        type: 'protein',
        label: 'Bystander',
        color: '#8b78d0',
        compartment: 'nucleus',
      },
    ],
    steps: [
      {
        id: 's1',
        title: 'Step 1',
        actions: [
          { type: 'cleave', target: 'dna.nick', lesion: 'nick' },
          { type: 'recruit', actor: 'sensor', target: 'dna.nick' },
          { type: 'recruit', actor: 'bystander', target: 'dna.distal' },
        ],
        ...stepOverrides,
      },
    ],
  };
}

const parseViewBox = (svg: string) =>
  svg.match(/viewBox="([^"]+)"/)![1]!.split(' ').map(Number) as [number, number, number, number];

describe('SVG focusBox and scene-anchored annotations (ADR 0006)', () => {
  it('omits focusBox, annotations, and the annotations layer when not authored', () => {
    const scene = buildSvgScene(compileMechanism(makeDoc()).at(0));
    expect(scene.focusBox).toBeUndefined();
    expect(scene.annotations).toBeUndefined();
    const svg = renderSvg(scene);
    expect(svg).not.toContain('data-layer="annotations"');
    expect(parseViewBox(svg)).toEqual([0, 0, scene.width, scene.height]);
  });

  it('computes a deterministic aspect-preserving focusBox for nucleic span, site, and actors', () => {
    const spanScene = buildSvgScene(compileMechanism(makeDoc({
      focus: { target: 'dna', span: [15, 35] },
    })).at(0));
    expect(spanScene.focusBox).toBeDefined();
    const box = spanScene.focusBox!;
    expect(box.width).toBeLessThan(spanScene.width);
    expect(box.height).toBeLessThan(spanScene.height);
    expect(box.width / box.height).toBeCloseTo(spanScene.width / spanScene.height, 1);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(spanScene.width + 0.1);
    expect(box.y + box.height).toBeLessThanOrEqual(spanScene.height + 0.1);
    // The focused span (x ≈ 144..336 on a 960px canvas) is inside the focusBox.
    expect(box.x).toBeLessThan(960 * 0.15);
    expect(box.x + box.width).toBeGreaterThan(960 * 0.35);

    // Determinism across repeated builds
    expect(buildSvgScene(compileMechanism(makeDoc({
      focus: { target: 'dna', span: [15, 35] },
    })).at(0)).focusBox).toEqual(box);

    // renderSvg and exportSvg both apply focusBox without un-zooming for distant unfocused actors
    const rendered = renderSvg(spanScene);
    expect(parseViewBox(rendered)).toEqual([box.x, box.y, box.width, box.height]);
    const exportedLight = exportSvg(spanScene, { theme: 'light' });
    const exportedDark = exportSvg(spanScene, { theme: 'dark' });
    expect(parseViewBox(exportedLight)).toEqual([box.x, box.y, box.width, box.height]);
    expect(parseViewBox(exportedDark)).toEqual([box.x, box.y, box.width, box.height]);
  });

  it('places non-overlapping note and alert annotations on sites and actors, renders them, and describes them', () => {
    const scene = buildSvgScene(compileMechanism(makeDoc({
      focus: { target: 'dna.nick', actors: ['sensor'] },
      annotations: [
        { id: 'nick-alert', target: 'dna.nick', text: 'Exposed 3′-OH and 5′-P break ends', emphasis: 'alert' },
        { id: 'sensor-note', target: 'sensor.pocket', text: 'Catalytic domain engages the break', emphasis: 'note' },
      ],
    })).at(0));

    expect(scene.annotations).toHaveLength(2);
    const [a0, a1] = scene.annotations!;
    expect(a0!.key).toBe('nick-alert');
    expect(a0!.emphasis).toBe('alert');
    expect(a1!.key).toBe('sensor-note');
    expect(a1!.emphasis).toBe('note');

    // The two annotation boxes must not overlap each other.
    const overlapX = Math.min(a0!.x + a0!.width / 2, a1!.x + a1!.width / 2) - Math.max(a0!.x - a0!.width / 2, a1!.x - a1!.width / 2);
    const overlapY = Math.min(a0!.y + a0!.height / 2, a1!.y + a1!.height / 2) - Math.max(a0!.y - a0!.height / 2, a1!.y - a1!.height / 2);
    expect(overlapX > 0 && overlapY > 0).toBe(false);

    // Focus box contains both annotations targeting focused entities.
    const box = scene.focusBox!;
    for (const ann of scene.annotations!) {
      expect(ann.x - ann.width / 2).toBeGreaterThanOrEqual(box.x - 1);
      expect(ann.x + ann.width / 2).toBeLessThanOrEqual(box.x + box.width + 1);
    }

    const svg = renderSvg(scene);
    expect(svg).toContain('data-layer="annotations"');
    expect(svg).toContain('class="mm-annotation mm-annotation--alert" data-key="annotation:nick-alert"');
    expect(svg).toContain('class="mm-annotation mm-annotation--note" data-key="annotation:sensor-note"');
    expect(svg).toContain('Exposed 3′-OH and 5′-P break ends');

    const exported = exportSvg(scene, { theme: 'dark' });
    expect(exported).toContain('.mm-annotation--alert');
    expect(exported).toContain('data-key="annotation:nick-alert"');

    const desc = describeScene(scene);
    expect(desc).toContain('Annotations:');
    expect(desc).toContain('Alert on DNA (nick): Exposed 3′-OH and 5′-P break ends');
    expect(desc).toContain('Note on Sensor (pocket): Catalytic domain engages the break');
  });

  it('wraps long annotation text into multiple tspan lines deterministically', () => {
    const longText = 'This is a deliberately long biological annotation that wraps cleanly across lines';
    expect(annotationLines(longText).length).toBeGreaterThan(1);
    const scene = buildSvgScene(compileMechanism(makeDoc({
      annotations: [{ target: 'sensor', text: longText }],
    })).at(0));
    const svg = renderSvg(scene);
    expect(svg).toContain('<tspan');
  });
});
