import { COMPOSED_COMPLEX_VISUAL, resolveProteinVisualProfile, type ProteinActorVisual, type ProteinActorVisuals } from '@molecular-motion/svg';

const COMPACT = resolveProteinVisualProfile({ architecture: 'compact' });
/** Cas9 as its two lobes side by side: recognition (left) and nuclease (right). Schematic, not a structure. */
const CAS9_VISUAL: ProteinActorVisual = {
  assembly: {
    members: [
      { visualSeed: 'rec-lobe', at: { x: -36, y: -4 }, radius: 54, visualProfile: COMPACT },
      { visualSeed: 'nuc-lobe', at: { x: 38, y: 6 }, radius: 50, visualProfile: COMPACT },
    ],
  },
  extent: 1.35,
};

/**
 * Presentation choices of this demo, by mechanism and actor id. They are not part of the mechanism
 * files: the proteasome stays one generic complex actor, drawn here as a composed barrel with two caps,
 * and Cas9 one protein actor, drawn with two lobes.
 */
export const PROTEIN_VISUALS: Record<string, ProteinActorVisuals> = {
  'crispr-cas9': { cas9: CAS9_VISUAL },
  'p53-mdm2-feedback': { proteasome: COMPOSED_COMPLEX_VISUAL },
};
