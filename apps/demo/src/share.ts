import { compileMechanism, validateMechanism, type MechanismDefinition } from '@molecular-motion/core';
import { parse } from 'yaml';

export interface SharedMechanism { source: string; stepIndex: number }
export interface ShareExample { id: string; source: string; definition: MechanismDefinition }

const MAX_DATA = 16_384;
const MAX_BYTES = 64 * 1024;
const TOO_LARGE = 'This mechanism is too large for a link. Shorten the YAML or share the file instead.';
const INVALID = 'This link is incomplete or damaged. Ask for a new link.';
const UNSUPPORTED = 'This browser cannot process compressed links. Try opening the playground in a newer browser.';

// Bound the output while reading. A small compressed link can expand to much more than its input.
async function transform(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream, limit: number) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const result = new Uint8Array(limit);
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return result.subarray(0, length);
    if (length + value.length > limit) {
      await reader.cancel();
      throw new Error(TOO_LARGE);
    }
    result.set(value, length);
    length += value.length;
  }
}

// Check external documents before the compiler expands copies or allocates snapshots.
// Gallery submissions must also be safe to render and share from the playground.
export function parseShareableSource(source: string) {
  const raw = parse(source, { maxAliasCount: 0 });
  if (!Array.isArray(raw?.actors) || !Array.isArray(raw?.steps)) throw new Error(INVALID);
  if (raw.steps.length > 256) throw new Error('Shared links support up to 256 steps.');
  let instances = 0;
  for (const actor of raw.actors) {
    instances += Number.isInteger(actor?.copies) && actor.copies > 0 ? actor.copies : 1;
    if (instances > 128) throw new Error('Shared links support up to 128 actor instances.');
    // Colours are embedded in SVG style declarations. Only accept literal colours from a link.
    if (actor?.color !== undefined && !/^(?:#[\da-f]{3,8}|[a-z]+|(?:rgb|hsl)a?\([\d.,% /+-]+\))$/i.test(actor.color)) {
      throw new Error('Use a hex, named, RGB or HSL colour to share this mechanism.');
    }
  }
  return validateMechanism(raw);
}

function checkDocument({ source, stepIndex }: SharedMechanism) {
  const definition = parseShareableSource(source);
  if (!definition.steps[stepIndex]) throw new Error(INVALID);
  compileMechanism(definition);
}

export async function shareUrl(document: SharedMechanism, examples: readonly ShareExample[], location: string): Promise<string> {
  const { source, stepIndex } = document;
  const url = new URL(location);
  url.search = '';
  const example = examples.find(item => item.source === source);
  if (example) {
    const step = example.definition.steps[stepIndex];
    if (!step) throw new Error(INVALID);
    url.hash = '/playground/example/' + example.id + '/' + step.id;
  } else {
    if (typeof CompressionStream === 'undefined') throw new Error(UNSUPPORTED);
    // v1 is a one-based step number and the exact UTF-8 source separated by a newline.
    const bytes = new TextEncoder().encode((stepIndex + 1) + '\n' + source);
    if (bytes.length > MAX_BYTES) throw new Error(TOO_LARGE);
    checkDocument(document);
    const gzip = await transform(bytes, new CompressionStream('gzip'), MAX_DATA * 3 / 4);
    const data = btoa(String.fromCharCode(...gzip)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    url.hash = '/playground/share/v1/' + data;
  }
  return url.href;
}

export async function openShare(path: string, examples: readonly ShareExample[]): Promise<SharedMechanism> {
  if (path.length > MAX_DATA + 'share/v1/'.length) throw new Error(TOO_LARGE);
  const [kind, version, data, ...rest] = path.split('/');
  if (rest.length || !data) throw new Error(INVALID);
  if (kind === 'example') {
    const example = examples.find(item => item.id === version);
    const stepIndex = example?.definition.steps.findIndex(step => step.id === data);
    if (!example || stepIndex === undefined || stepIndex < 0) throw new Error('This example or step is no longer available.');
    return { source: example.source, stepIndex };
  }
  if (kind !== 'share' || version !== 'v1') throw new Error('This link uses an unsupported format.');
  if (typeof DecompressionStream === 'undefined') throw new Error(UNSUPPORTED);
  try {
    if (!/^[\w-]+$/.test(data)) throw new Error(INVALID);
    const bytes = Uint8Array.from(atob(data.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
    const decoded = await transform(bytes, new DecompressionStream('gzip'), MAX_BYTES);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(decoded);
    const header = /^([1-9]\d*)\n/.exec(text);
    if (!header) throw new Error(INVALID);
    const document = { stepIndex: Number(header[1]) - 1, source: text.slice(header[0].length) };
    checkDocument(document);
    return document;
  } catch (error) {
    if (error instanceof Error && error.message === TOO_LARGE) throw error;
    throw new Error(INVALID, { cause: error });
  }
}
