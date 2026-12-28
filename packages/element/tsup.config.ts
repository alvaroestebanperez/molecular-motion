import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { defineConfig } from 'tsup';

const read = (path: string) => readFileSync(path, 'utf8').trim();
const yaml = dirname(createRequire(import.meta.url).resolve('yaml/package.json'));

/**
 * The file for a CDN: one ES module with everything in it, which registers the tag when it loads. It
 * carries the code of the YAML parser, so it carries its licence too. The modules for bundlers are
 * built by the command line in `package.json`, as in the other packages.
 */
export default defineConfig({
  entry: { 'molecular-motion': 'src/define.ts' },
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  splitting: false,
  noExternal: [/.*/],
  define: { __MM_STANDALONE__: 'true' },
  banner: { js: `/*! @molecular-motion/element, MIT\n\n${read('LICENSE')}\n\nIncludes yaml, ISC\n\n${read(join(yaml, 'LICENSE'))}\n*/` },
});
