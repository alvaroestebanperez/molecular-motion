// @vitest-environment happy-dom
import { compileMechanism } from '@molecular-motion/core';
import { afterEach, expect, it, vi } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { exportMovie, videoFormat } from '../src/movie/encode';
import { prepare, samples, transition, type Clip } from '../src/movie/frames';

const clip: Clip = { first: 1, last: 2, seconds: 2, captions: true, theme: 'dark' };
const gene = EXAMPLES.find(item => item.id === 'gene-expression')!;
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it.each([10, 24])('covers every frame exactly once at %i fps, including the final pause', fps => {
  for (const seconds of [1, 2, 3, 4]) {
    const timeline = [...samples(3, seconds, fps)];
    let cursor = 0;
    for (const sample of timeline) {
      expect(sample.start).toBe(cursor);
      expect(sample.index).toBe(Math.floor(cursor / (seconds * fps)));
      expect(sample.length).toBeGreaterThan(0);
      cursor += sample.length;
    }
    expect(cursor).toBe(3 * fps * seconds);
    expect(timeline.filter(s => s.progress === 1).map(s => s.index)).toEqual([0, 1, 2]);
    expect(timeline.at(-1)!.length).toBeGreaterThan(1);
  }
});

it('holds a single selected step without pulling in the previous scene', () => {
  expect([...samples(1, 3, 10)]).toEqual([{ index: 0, progress: 1, start: 0, length: 30 }]);
});

it('draws intermediate RNA geometry, and seeking gives the same frame twice', async () => {
  const { drawings } = await prepare(compileMechanism(gene.definition), clip, undefined, new AbortController().signal);
  expect(drawings).toHaveLength(2);
  const draw = transition(drawings[0]!, drawings[1]!);
  // During elongation the growing RNA is paired with the template strand.
  const transcript = (progress: number) => new DOMParser().parseFromString(draw(progress), 'image/svg+xml')
    .querySelector('[data-layer="pairings"] .mm-dna__nascent')!.getAttribute('d');
  const early = transcript(.1);
  expect(early).toBeTruthy();
  expect(transcript(.75)).not.toBe(early);
  expect(transcript(.1)).toBe(early);
});

it('encodes a looping GIF with the real encoder and releases temporary SVG URLs', async () => {
  const pixels = new Uint8ClampedArray(800 * 450 * 4).fill(255);
  const context = { canvas: { width: 800, height: 450 }, fillRect: vi.fn(), drawImage: vi.fn(),
    getImageData: () => ({ data: pixels }), fillText: vi.fn(), measureText: () => ({ width: 50 }) };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  vi.stubGlobal('Image', class { async decode() {} });
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:frame');
  const release = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const progress = vi.fn();
  const file = await exportMovie(gene.definition, undefined, clip, 'gif', new AbortController().signal, progress);
  expect(file.type).toBe('image/gif');
  const bytes = new Uint8Array(await file.arrayBuffer());
  expect(new TextDecoder().decode(bytes.slice(0, 6))).toBe('GIF89a');
  expect(new TextDecoder().decode(bytes)).toContain('NETSCAPE2.0');
  expect(bytes.at(-1)).toBe(0x3b);
  expect(progress).toHaveBeenLastCalledWith(1);
  expect(context.fillText).toHaveBeenCalledWith('Elongation', expect.any(Number), expect.any(Number), expect.any(Number));
  expect(release).toHaveBeenCalledTimes([...samples(2, 2, 10)].length);
});

it('stops preparing a clip on cancellation', async () => {
  const controller = new AbortController();
  const pending = prepare(compileMechanism(gene.definition), clip, undefined, controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
});

it('offers a GIF without requiring WebCodecs', async () => {
  vi.stubGlobal('VideoEncoder', undefined);
  expect(await videoFormat()).toBeNull();
});
