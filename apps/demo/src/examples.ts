import { parseMechanism } from '@molecular-motion/core/yaml';
import { COMPOSED_COMPLEX_VISUAL, type ProteinActorVisuals } from '@molecular-motion/svg';
import type { ShareExample } from './share';
import parpSource from '../../../examples/parp1-ssb-repair.yaml?raw';
import hrSource from '../../../examples/homologous-recombination.yaml?raw';
import egfrSource from '../../../examples/egfr-dimerization.yaml?raw';
import p53Source from '../../../examples/p53-mdm2-feedback.yaml?raw';
import cgasSource from '../../../examples/cgas-sting.yaml?raw';
import geneExpressionSource from '../../../examples/gene-expression.yaml?raw';
import dhjSource from '../../../examples/double-holliday-junction.yaml?raw';

export interface Example extends ShareExample { proteinVisuals?: ProteinActorVisuals }
/**
 * Presentation choices of this demo, by mechanism and actor id. They are not part of the mechanism
 * files: the proteasome stays one generic complex actor, drawn here as a composed barrel with two caps.
 */
export const PROTEIN_VISUALS: Record<string, ProteinActorVisuals> = {
  'p53-mdm2-feedback': { proteasome: COMPOSED_COMPLEX_VISUAL },
};
export const EXAMPLES: Example[] = [parpSource, hrSource, egfrSource, p53Source, cgasSource, geneExpressionSource, dhjSource].map(source => {
  const definition = parseMechanism(source);
  return { id: definition.mechanism.id, source, definition, proteinVisuals: PROTEIN_VISUALS[definition.mechanism.id] };
});
