import { gzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { MECHANISMS, QUICK_START } from '../src/site/pages';
import { openShare, shareUrl } from '../src/share';

const examples = Object.values(MECHANISMS);
const base = 'https://example.test/app/?private=1#/playground/share/v1/old';
const path = (url: string) => new URL(url).hash.slice('#/playground/'.length);
const packed = (source: string, step = 1) => 'share/v1/' + gzipSync(step + '\n' + source).toString('base64url');

describe('mechanism links', () => {
  it.each(examples)('uses a short link for the exact $id example', async example => {
    const stepIndex = example.definition.steps.length - 1;
    const doc = { source: example.source, stepIndex };
    const link = await shareUrl(doc, examples, base);
    expect(link).toBe('https://example.test/app/#/playground/example/' + example.id + '/' + example.definition.steps[stepIndex]!.id);
    expect(await openShare(path(link), examples)).toEqual(doc);
  });

  it.each(examples)('round trips the edited $id source and step without an example catalog', async example => {
    const doc = { source: example.source + '\n# β — 5′ 🧬 /?#\r\n', stepIndex: Math.min(2, example.definition.steps.length - 1) };
    const link = await shareUrl(doc, examples, base);
    expect(link).toMatch(/^https:\/\/example\.test\/app\/#\/playground\/share\/v1\/[\w-]+$/);
    expect(await openShare(path(link), [])).toEqual(doc);
  });

  it('can read gzip links made outside the browser', async () => {
    const source = examples[0]!.source;
    expect(await openShare(packed(source, 2), [])).toEqual({ source, stepIndex: 1 });
  });

  it.each([
    'example/missing/step', 'example/gene-expression/unknown', 'share/v1/', 'share/v2/anything',
    'share/v1/abc%20', 'share/v1/dGVzdA', 'share/v1/x/y', packed('steps: []'),
    packed(examples[0]!.source, 0), packed(examples[0]!.source, 999), packed(examples[0]!.source).slice(0, -4),
    packed(QUICK_START.replace('type: protein', 'type: protein\n    copies: 129')),
    packed(QUICK_START.replace('type: protein', 'type: protein\n    color: url(example)')),
    packed(QUICK_START.replace('label: DNA ligase', 'label: &label DNA ligase\n    description: *label')),
    packed(QUICK_START.replace('type: cleave', 'type: ligate')),
  ])('rejects invalid link %#', async link => {
    await expect(openShare(link, examples)).rejects.toThrow();
  });

  it('bounds both the encoded link and the inflated source', async () => {
    const source = '#'.repeat(65537);
    await expect(shareUrl({ source, stepIndex: 0 }, [], base)).rejects.toThrow(/too large/);
    await expect(openShare('share/v1/' + 'a'.repeat(16385), [])).rejects.toThrow(/too large/);
    await expect(openShare(packed(source), [])).rejects.toThrow(/too large/);
  });

  it('checks size after compression even when the source fits', async () => {
    const noise = Array.from({ length: 6000 }, (_, i) => Math.imul(i, 2654435761).toString(36)).join('');
    await expect(shareUrl({ source: QUICK_START + '\n# ' + noise, stepIndex: 0 }, [], base)).rejects.toThrow(/too large/);
  });

  it('explains unavailable compression without breaking short links', async () => {
    const doc = { source: examples[0]!.source, stepIndex: 1 };
    vi.stubGlobal('CompressionStream', undefined);
    vi.stubGlobal('DecompressionStream', undefined);
    try {
      await expect(shareUrl(doc, [], base)).rejects.toThrow(/browser/);
      await expect(openShare(packed(doc.source), [])).rejects.toThrow(/browser/);
      expect(await openShare(path(await shareUrl(doc, examples, base)), examples)).toEqual(doc);
    } finally { vi.unstubAllGlobals(); }
  });
});
