import { parseShareableSource, type ShareExample } from './share';
import { PROTEIN_VISUALS } from './visuals';
import type { ProteinActorVisuals } from '@molecular-motion/svg';

export { PROTEIN_VISUALS };

export interface Example extends ShareExample {
  author: string;
  category: string;
  poster: string;
  proteinVisuals?: ProteinActorVisuals;
}

// Gallery annotations are comments so the same file stays valid against the public schema.
function readExample(path: string, source: string): Example {
  let definition;
  try { definition = parseShareableSource(source); }
  catch (error) { throw new Error(`${path}: ${error}`, { cause: error }); }
  const { id } = definition.mechanism;
  const fail = (message: string): never => { throw new Error(`${path}: ${message}`); };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || !path.endsWith('/' + id + '.yaml')) {
    fail('Use a lowercase, hyphen-separated mechanism.id matching the filename.');
  }
  if (id === 'share') fail('The embed player reserves the ID "share".');
  const lines = source.split(/\r?\n/);
  const header = lines.slice(0, lines.findIndex(line => line.trim() && !line.startsWith('#')));
  const annotation = (key: string) => {
    const values = header.filter(line => line.startsWith('# @' + key + ' '));
    const value = values[0]?.slice(key.length + 4).trim();
    if (values.length !== 1 || !value) return fail('Expected one # @' + key + ' comment before the document.');
    return value;
  };
  const author = annotation('author');
  const category = annotation('category');
  const poster = annotation('poster');
  if (!definition.steps.some(step => step.id === poster)) fail('Unknown @poster step ' + poster);
  if (definition.steps.some(step => !/^[a-zA-Z0-9_-]+$/.test(step.id))) fail('Use URL-safe step IDs.');
  if (!definition.references.length) fail('Include at least one scientific reference.');
  return { id, source, definition, author, category, poster, proteinVisuals: Object.hasOwn(PROTEIN_VISUALS, id) ? PROTEIN_VISUALS[id] : undefined };
}

export function catalogue(files: Record<string, string>): Example[] {
  const entries = Object.entries(files).map(([path, source]) => readExample(path, source));
  // Keep the original default when a new contribution sorts before it.
  return entries.sort((a, b) => Number(b.id === 'parp1-ssb-repair') - Number(a.id === 'parp1-ssb-repair') || a.id.localeCompare(b.id));
}

export const EXAMPLES = catalogue(import.meta.glob<string>('../../../examples/*.yaml', {
  query: '?raw', import: 'default', eager: true,
}));
