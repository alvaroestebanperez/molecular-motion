import {
  STANDARD_COMPARTMENTS,
  builtinRegistry,
  type ActionDefinition,
  type ActionRegistry,
} from '@molecular-motion/core';

export const MINIMAL_AI_EXAMPLE_YAML = `schemaVersion: 8

mechanism:
  id: kinase-activation
  name: Receptor-mediated kinase activation

compartments: [extracellular, membrane, cytoplasm]

actors:
  - id: ligand
    type: molecule
    label: Ligand
    compartment: extracellular
  - id: receptor
    type: protein
    label: Receptor
    compartment: membrane
    initial: { activity: inactive }
  - id: kinase
    type: protein
    label: Kinase
    compartment: cytoplasm
    initial: { activity: inactive }

steps:
  - id: ligand-binding
    title: Ligand binding
    summary: Extracellular ligand binds and activates the receptor
    actions:
      - type: bind
        actor: ligand
        target: receptor
      - type: activate
        actor: receptor
        by: ligand
  - id: kinase-activation
    title: Kinase phosphorylation
    summary: Active receptor phosphorylates and activates the kinase
    actions:
      - type: phosphorylate
        actor: kinase
        by: receptor
      - type: activate
        actor: kinase
        by: receptor`;

function formatActionSignature(def: ActionDefinition): string {
  const params = Object.entries(def.fields).map(([name, spec]) => {
    const suffix = spec.required ? '' : '?';
    if (spec.kind === 'enum') return `${name}${suffix}: ${spec.values.join('|')}`;
    return `${name}${suffix}`;
  });
  return `- ${def.type}(${params.join(', ')}) — ${def.description}`;
}

/**
 * Build a compact, self-contained prompt that biologists can paste into any AI
 * assistant to generate valid Molecular Motion schemaVersion 8 YAML.
 */
export function buildAiPrompt(registry: ActionRegistry = builtinRegistry): string {
  const actions = registry.list();
  const primitives = actions.filter(def => def.kind === 'primitive').map(formatActionSignature);
  const aliases = actions.filter(def => def.kind === 'alias').map(formatActionSignature);
  const compartments = Object.keys(STANDARD_COMPARTMENTS).join(', ');

  return `You are generating a Molecular Motion mechanism file in valid YAML (schemaVersion: 8).
Return ONLY a single YAML code block — no prose outside the YAML.

Core rules (schemaVersion: 8):
1. Required top-level keys: schemaVersion: 8, mechanism ({ id, name, description? }), actors, steps.
   Optional top-level keys: compartments, alignments, references.
2. IDs (mechanism.id, actor.id, site.id, step.id) must be lowercase hyphenated strings (e.g. "dna-repair").
3. Valid actor.type values: dna, rna, protein, molecule, complex.
   - Use copies: N (integer >= 2) for multiple copies, referenced as "actor#1", "actor#2", etc.
   - Nucleic acids accept nucleic: { length: <int>, form?: duplex|single } and sites with point (at: <int>) or span ([from, to], 0 <= from < to <= length).
4. Standard compartments: ${compartments}. Every actor.compartment and translocate.to must be declared in compartments.
5. Optional step-level presentation metadata (always name biological entities, never pixels or camera coordinates):
   - focus: { actors?: [actor...], target?: actor|actor.site, span?: [from, to] } (at least one of actors or target; span only when target is a dna/rna actor).
   - annotations: [{ id?: string, target: actor|actor.site, text: string, emphasis?: note|alert }].
6. State invariants:
   - Every referenced actor, actor.site, alignment, and compartment must be declared first.
   - Every action also accepts optional by: <actor> and duration: <ms>.
   - Group concurrent actions with \`- parallel: [...]\` or sequential ones with \`- sequence: [...]\`.
   - synthesize requires initial: { present: false }; ligate requires a prior strand break; translocate requires a different compartment; pair/invade requires an alignment and unpaired/unwound strands; extend adds nucleotides from a 3' end into a missing gap; join-strands creates (or removes with remove: true) a single directed 5'->3' covalent bond between two different nucleic acids without requiring an alignment.

Registered primitive actions:
${primitives.join('\n')}

Registered biological aliases:
${aliases.join('\n')}

Minimal valid example:
\`\`\`yaml
${MINIMAL_AI_EXAMPLE_YAML}
\`\`\`

Convert the following biological mechanism description into valid Molecular Motion YAML:
`;
}
