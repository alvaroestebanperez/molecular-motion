import { expect, it } from 'vitest';

// No DOM here: what a site rendered on a server does with the module.
it('loads where there is no DOM', async () => {
  expect(typeof HTMLElement).toBe('undefined');
  const { MolecularMotionElement } = await import('../src/define');
  expect(MolecularMotionElement.observedAttributes).toContain('src');
});
