import { MolecularMotionElement } from './element';

export { MolecularMotionElement };
export { hasThreeRenderer, registerThreeRenderer } from './three';
export type { ThreeRendererLoader, ThreeRendererModule, ThreeStageLike, ThreeStageLikeOptions, ViewMode } from './three';

/** Register `<molecular-motion>`. Does nothing if the tag is taken, or outside a browser. */
export function defineMolecularMotionElement(): void {
  if (typeof customElements === 'undefined' || customElements.get('molecular-motion')) return;
  customElements.define('molecular-motion', MolecularMotionElement);
}

declare global {
  interface HTMLElementTagNameMap { 'molecular-motion': MolecularMotionElement }
}
