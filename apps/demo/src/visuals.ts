import { COMPOSED_COMPLEX_VISUAL, type ProteinActorVisuals } from '@molecular-motion/svg';

/**
 * Presentation choices of this demo, by mechanism and actor id. They are not part of the mechanism
 * files: the proteasome stays one generic complex actor, drawn here as a composed barrel with two caps.
 */
export const PROTEIN_VISUALS: Record<string, ProteinActorVisuals> = {
  'p53-mdm2-feedback': { proteasome: COMPOSED_COMPLEX_VISUAL },
};
