import { MolecularMotionElement } from './element';

export { MolecularMotionElement };

/** Register `<molecular-motion>`. Does nothing if the tag is taken, or outside a browser. */
export function defineMolecularMotionElement(): void {
  if (typeof customElements === 'undefined' || customElements.get('molecular-motion')) return;
  customElements.define('molecular-motion', MolecularMotionElement);
}

declare global {
  interface HTMLElementTagNameMap { 'molecular-motion': MolecularMotionElement }
}
