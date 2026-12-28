import { builtinRegistry, compileMechanism } from '@molecular-motion/core';
import { buildSvgScene, exportSvg, mechanismReservation } from '@molecular-motion/svg';
import { describe, expect, it } from 'vitest';
import { MINIMAL_AI_EXAMPLE_YAML, buildAiPrompt } from '../src/ai-prompt';
import {
  detectTargetStep,
  insertActionIntoYaml,
  insertActorIntoYaml,
  insertStepIntoYaml,
  slugifyId,
  uniqueId,
  yamlScalar,
} from '../src/guided-yaml';
import { PLAYGROUND_TEMPLATES } from '../src/playground-templates';
import { analyzeYaml } from '../src/yaml-assist';

describe('playground biological templates', () => {
  it('provides all 4 archetype templates and every step compiles and renders to SVG', () => {
    expect(PLAYGROUND_TEMPLATES.map(t => t.id)).toEqual([
      'protein-dna-binding',
      'membrane-nucleus-signalling',
      'dna-break-repair',
      'transcription-rna-pairing',
    ]);

    for (const template of PLAYGROUND_TEMPLATES) {
      expect(template.source, `${template.id} schemaVersion`).toContain('schemaVersion: 8');
      const analysis = analyzeYaml(template.source);
      expect(analysis.diagnostics, `${template.id} diagnostics`).toEqual([]);
      expect(analysis.definition, `${template.id} definition`).not.toBeNull();

      const compiled = compileMechanism(analysis.definition!);
      const reservation = mechanismReservation(compiled);
      expect(compiled.length).toBeGreaterThanOrEqual(3);

      for (let i = 0; i < compiled.length; i++) {
        const snapshot = compiled.at(i);
        const scene = buildSvgScene(snapshot, { reservation });
        const svg = exportSvg(scene, { theme: 'light' });
        expect(svg).toContain('<svg');
        expect(scene.actors.length + scene.nucleicAcids.length).toBeGreaterThan(0);
      }
    }
  });

  it('matches the required biological structure for each template', () => {
    const byId = Object.fromEntries(PLAYGROUND_TEMPLATES.map(t => [t.id, analyzeYaml(t.source).definition!]));

    // 1. Protein–DNA binding: DNA + protein + 3 steps
    expect(byId['protein-dna-binding']!.steps).toHaveLength(3);
    expect(byId['protein-dna-binding']!.actors.some(a => a.type === 'dna')).toBe(true);
    expect(byId['protein-dna-binding']!.actors.some(a => a.type === 'protein')).toBe(true);

    // 2. Membrane -> nucleus signalling: 4 compartments + translocation
    expect(byId['membrane-nucleus-signalling']!.compartments.map(c => c.id))
      .toEqual(['extracellular', 'membrane', 'cytoplasm', 'nucleus']);
    expect(PLAYGROUND_TEMPLATES.find(t => t.id === 'membrane-nucleus-signalling')!.source)
      .toContain('type: translocate');

    // 3. DNA break & repair: cleave + recruitment + ligate
    const repairYaml = PLAYGROUND_TEMPLATES.find(t => t.id === 'dna-break-repair')!.source;
    expect(repairYaml).toContain('type: cleave');
    expect(repairYaml).toContain('type: recruit');
    expect(repairYaml).toContain('type: ligate');

    // 4. Transcription / RNA pairing: DNA + partial RNA + alignment + unwind + pair + extend
    const txDef = byId['transcription-rna-pairing']!;
    const txYaml = PLAYGROUND_TEMPLATES.find(t => t.id === 'transcription-rna-pairing')!.source;
    expect(txDef.alignments.length).toBeGreaterThanOrEqual(1);
    expect(txDef.actors.some(a => a.type === 'dna')).toBe(true);
    expect(txDef.actors.some(a => a.type === 'rna' && Boolean(a.initial?.nucleic?.missing?.length))).toBe(true);
    expect(txYaml).toContain('type: unwind');
    expect(txYaml).toContain('type: pair');
    expect(txYaml).toContain('type: extend');
  });
});

describe('guided YAML insertion generators', () => {
  const BASE = PLAYGROUND_TEMPLATES[0]!.source;

  it('inserts actors cleanly, handles nucleic length, and declares missing compartments automatically', () => {
    const withProtein = insertActorIntoYaml(BASE, {
      id: 'mediator',
      label: 'Mediator complex',
      type: 'complex',
      compartment: 'cytoplasm',
    });
    expect(withProtein.value).toContain('compartments: [nucleus, cytoplasm]');
    expect(withProtein.value).toContain('- id: mediator');
    expect(withProtein.value).toContain('type: complex');
    expect(withProtein.value).toContain('label: Mediator complex');
    expect(withProtein.value).toContain('compartment: cytoplasm');
    expect(analyzeYaml(withProtein.value).diagnostics).toEqual([]);

    const withRna = insertActorIntoYaml(withProtein.value, {
      id: 'guide-rna',
      label: 'Guide RNA',
      type: 'rna',
      compartment: 'nucleus',
      length: 24,
    });
    expect(withRna.value).toContain('nucleic: { length: 24 }');
    expect(analyzeYaml(withRna.value).diagnostics).toEqual([]);
  });

  it('appends a new step and moves caret inside its actions array while staying valid', () => {
    const withStep = insertStepIntoYaml(BASE, {
      id: 'release-complex',
      title: 'Complex release',
      summary: 'Coactivator dissociates from the promoter',
    });
    expect(withStep.value).toContain('- id: release-complex');
    expect(withStep.value).toContain('title: Complex release');
    expect(withStep.value).toContain('summary: Coactivator dissociates from the promoter');
    expect(withStep.value.slice(withStep.caret - 1, withStep.caret + 1)).toBe('[]');
    expect(analyzeYaml(withStep.value).diagnostics).toEqual([]);

    const target = detectTargetStep(withStep.value, withStep.caret);
    expect(target).toEqual({ index: 3, id: 'release-complex', title: 'Complex release' });
  });

  it('inserts actions into the step at cursor (expanding empty actions: []) or falls back to last step', () => {
    // Chain: + Step then immediately + Action at the returned caret
    const withStep = insertStepIntoYaml(BASE, { id: 'release', title: 'Release' });
    const withAction = insertActionIntoYaml(withStep.value, withStep.caret, {
      type: 'unbind',
      fields: { actor: 'coactivator' },
    });
    expect(withAction.value).not.toContain('actions: []');
    expect(withAction.value).toContain('      - type: unbind\n        actor: coactivator');
    expect(analyzeYaml(withAction.value).diagnostics).toEqual([]);

    // Cursor inside step 1 inserts into step 1 specifically
    const step1Offset = BASE.indexOf('id: bind-promoter');
    expect(detectTargetStep(BASE, step1Offset)?.id).toBe('bind-promoter');
    const insertedStep1 = insertActionIntoYaml(BASE, step1Offset, {
      type: 'show',
      fields: { actor: 'coactivator' },
    });
    const def1 = analyzeYaml(insertedStep1.value).definition!;
    expect(def1.steps[0]!.actions).toHaveLength(2);
    expect(def1.steps[2]!.actions).toHaveLength(1);

    // Cursor outside steps (offset 0) falls back to the last step
    expect(detectTargetStep(BASE, 0)?.id).toBe('recruit-coactivator');
    const insertedLast = insertActionIntoYaml(BASE, 0, {
      type: 'activate',
      fields: { actor: 'coactivator', by: 'factor' },
    });
    const defLast = analyzeYaml(insertedLast.value).definition!;
    expect(defLast.steps[2]!.actions).toHaveLength(2);
  });

  it('formats intervals, actor lists, booleans and safe YAML scalars', () => {
    expect(slugifyId('  Phosphorylation @ Tyr1068! ')).toBe('phosphorylation-tyr1068');
    expect(uniqueId('step', ['step', 'step-2'])).toBe('step-3');
    expect(yamlScalar('safe-id')).toBe('safe-id');
    expect(yamlScalar('true')).toBe('"true"');
    expect(yamlScalar('Pol II: active')).toBe('"Pol II: active"');

    const withExtra = insertActionIntoYaml(BASE, 0, {
      type: 'set-state',
      fields: { target: 'coactivator', visible: false, duration: 500 },
    });
    expect(withExtra.value).toContain('visible: false');
    expect(withExtra.value).toContain('duration: 500');
    expect(analyzeYaml(withExtra.value).diagnostics).toEqual([]);
  });
});

describe('AI prompt generator', () => {
  it('generates a compact schemaVersion 8 prompt containing all builtin actions, focus/annotations guidance, and a valid example', () => {
    const prompt = buildAiPrompt();
    expect(prompt).toContain('schemaVersion: 8');
    expect(prompt).toContain('join-strands');
    expect(prompt).toContain('focus:');
    expect(prompt).toContain('annotations:');
    for (const action of builtinRegistry.list()) {
      expect(prompt).toContain(`- ${action.type}(`);
    }
    expect(prompt).toContain('extracellular, membrane, cytoplasm, nucleus');

    const exampleAnalysis = analyzeYaml(MINIMAL_AI_EXAMPLE_YAML);
    expect(exampleAnalysis.diagnostics).toEqual([]);
    expect(exampleAnalysis.definition?.steps).toHaveLength(2);
  });
});
