import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      // The more specific entries first: an alias matches by prefix.
      '@molecular-motion/core/yaml': fileURLToPath(new URL('./packages/core/src/yaml.ts', import.meta.url)),
      '@molecular-motion/core': fileURLToPath(new URL('./packages/core/src/index.ts', import.meta.url)),
      '@molecular-motion/svg/dom': fileURLToPath(new URL('./packages/svg/src/dom.ts', import.meta.url)),
      '@molecular-motion/svg': fileURLToPath(new URL('./packages/svg/src/index.ts', import.meta.url)),
      '@molecular-motion/element': fileURLToPath(new URL('./packages/element/src/index.ts', import.meta.url)),
      '@molecular-motion/three': fileURLToPath(new URL('./packages/three/src/index.ts', import.meta.url)),
      '@molecular-motion/react': fileURLToPath(new URL('./packages/react/src/index.tsx', import.meta.url)),
    },
  },
});
