import { builtinRegistry } from '@molecular-motion/core';
import { describe, expect, it } from 'vitest';
import {
  analyzeYaml,
  applyYamlSuggestion,
  cursorPositionAt,
  extractDocumentSymbols,
  getYamlCompletions,
} from '../src/yaml-assist';

const SAMPLE = `schemaVersion: 7
mechanism:
  id: demo-repair
  name: Demo repair
  references: [ref-1]

references:
  - id: ref-1
    citation: Smith et al. (2025) Nature
    pmid: "12345678"

compartments: [nucleus, cytoplasm]

actors:
  - id: dna
    type: dna
    label: DNA
    compartment: nucleus
    nucleic: { length: 100 }
    sites:
      - id: lesion
        type: guanine
        at: 50
        strand: top

  - id: parp1
    type: protein
    label: PARP1
    compartment: nucleus
    interfaces:
      - id: zinc
      - id: catalytic

  - id: rad51
    type: protein
    label: RAD51
    compartment: nucleus
    copies: 3

alignments:
  - id: sister
    between: [dna, dna]
    a: { acid: dna, span: [0, 20] }
    b: { acid: dna, span: [50, 70] }

steps:
  - id: detect
    title: Damage detection
    actions:
      - type: bind
        actor: parp1
        target: dna.lesion
`;

function withCursor(template: string): { source: string; offset: number } {
  const offset = template.indexOf('|');
  if (offset === -1) throw new Error('Expected cursor marker "|"');
  return { source: template.slice(0, offset) + template.slice(offset + 1), offset };
}

describe('yaml-assist completions', () => {
  it('suggests missing root keys at column 0 and prioritizes required keys', () => {
    const { source, offset } = withCursor(`schemaVersion: 7\n|\n`);
    const result = getYamlCompletions(source, offset);
    const labels = result.suggestions.map(s => s.label);
    expect(labels).not.toContain('schemaVersion');
    expect(labels.slice(0, 3)).toEqual(['mechanism', 'actors', 'steps']);
    expect(labels).toEqual(expect.arrayContaining(['compartments', 'alignments', 'references']));
  });

  it('filters root keys by prefix and inserts block snippet cleanly', () => {
    const { source, offset } = withCursor(`schemaVersion: 7\nact|`);
    const result = getYamlCompletions(source, offset);
    expect(result.suggestions.map(s => s.label)).toEqual(['actors']);
    expect(result.autoTrigger).toBe(true);
    const applied = applyYamlSuggestion(source, result, result.suggestions[0]!);
    expect(applied.value).toBe('schemaVersion: 7\nactors:\n  - ');
    expect(applied.caret).toBe(applied.value.length);
  });

  it('suggests actors[], sites[], and steps[] fields with enum values', () => {
    const actorCtx = withCursor(`schemaVersion: 7\nactors:\n  - id: p1\n    |`);
    const actorKeys = getYamlCompletions(actorCtx.source, actorCtx.offset).suggestions.map(s => s.label);
    expect(actorKeys[0]).toBe('type');
    expect(actorKeys).toEqual(expect.arrayContaining(['label', 'compartment', 'sites', 'nucleic', 'initial']));
    expect(actorKeys).not.toContain('id');

    const typeCtx = withCursor(`schemaVersion: 7\nactors:\n  - id: p1\n    type: |`);
    expect(getYamlCompletions(typeCtx.source, typeCtx.offset).suggestions.map(s => s.label))
      .toEqual(['dna', 'rna', 'protein', 'molecule', 'complex']);

    const siteCtx = withCursor(`schemaVersion: 7\nactors:\n  - id: dna\n    type: dna\n    sites:\n      - id: s1\n        strand: |`);
    expect(getYamlCompletions(siteCtx.source, siteCtx.offset).suggestions.map(s => s.label))
      .toEqual(['top', 'bottom', 'both']);

    const stepCtx = withCursor(`schemaVersion: 8\nsteps:\n  - id: s1\n    |`);
    const stepKeys = getYamlCompletions(stepCtx.source, stepCtx.offset).suggestions.map(s => s.label);
    expect(stepKeys.slice(0, 2)).toEqual(['title', 'actions']);
    expect(stepKeys).toEqual(expect.arrayContaining(['summary', 'description', 'keyEvents', 'references', 'focus', 'annotations', 'duration']));

    const verCtx = withCursor(`schemaVersion: |`);
    expect(getYamlCompletions(verCtx.source, verCtx.offset).suggestions.map(s => s.label)).toEqual(['8']);
  });

  it('completes step.focus and step.annotations keys, actors, actor.site targets, and emphasis enums', () => {
    const base = SAMPLE.replace('schemaVersion: 7', 'schemaVersion: 8');

    const focusKeysCtx = withCursor(`${base}    focus:\n      |`);
    expect(getYamlCompletions(focusKeysCtx.source, focusKeysCtx.offset).suggestions.map(s => s.label))
      .toEqual(expect.arrayContaining(['actors', 'target', 'span']));

    const focusTargetCtx = withCursor(`${base}    focus:\n      target: |`);
    const focusTargets = getYamlCompletions(focusTargetCtx.source, focusTargetCtx.offset).suggestions.map(s => s.label);
    expect(focusTargets).toEqual(expect.arrayContaining(['dna.lesion', 'dna', 'parp1', 'rad51#1', 'rad51#2', 'rad51#3']));

    const focusActorsFlowCtx = withCursor(`${base}    focus:\n      actors: [parp1, |]`);
    expect(getYamlCompletions(focusActorsFlowCtx.source, focusActorsFlowCtx.offset).suggestions.map(s => s.label))
      .toEqual(['dna', 'parp1', 'rad51#1', 'rad51#2', 'rad51#3']);

    const focusActorsBlockCtx = withCursor(`${base}    focus:\n      actors:\n        - |`);
    expect(getYamlCompletions(focusActorsBlockCtx.source, focusActorsBlockCtx.offset).suggestions.map(s => s.label))
      .toEqual(['dna', 'parp1', 'rad51#1', 'rad51#2', 'rad51#3']);

    const annKeysCtx = withCursor(`${base}    annotations:\n      - |`);
    const annKeys = getYamlCompletions(annKeysCtx.source, annKeysCtx.offset).suggestions.map(s => s.label);
    expect(annKeys.slice(0, 2)).toEqual(['target', 'text']);
    expect(annKeys).toEqual(expect.arrayContaining(['id', 'emphasis']));

    const annTargetCtx = withCursor(`${base}    annotations:\n      - target: |`);
    const annTargets = getYamlCompletions(annTargetCtx.source, annTargetCtx.offset).suggestions.map(s => s.label);
    expect(annTargets).toEqual(expect.arrayContaining(['dna.lesion', 'parp1', 'rad51#1']));

    const annEmphasisCtx = withCursor(`${base}    annotations:\n      - target: dna.lesion\n        text: Break\n        emphasis: |`);
    expect(getYamlCompletions(annEmphasisCtx.source, annEmphasisCtx.offset).suggestions.map(s => s.label))
      .toEqual(['note', 'alert']);
  });

  it('suggests all registered actions and aliases for action.type', () => {
    const { source, offset } = withCursor(`${SAMPLE}      - type: |`);
    const result = getYamlCompletions(source, offset);
    const allRegistered = builtinRegistry.list().map(a => a.type);
    expect(result.suggestions.map(s => s.label)).toEqual(allRegistered);
    expect(result.autoTrigger).toBe(true);
    expect(result.suggestions.find(s => s.label === 'bind')?.kind).toBe('action');
    expect(result.suggestions.find(s => s.label === 'phosphorylate')?.kind).toBe('alias');
  });

  it('suggests valid fields specific to the chosen action type', () => {
    const bindCtx = withCursor(`${SAMPLE}      - type: bind\n        |`);
    const bindResult = getYamlCompletions(bindCtx.source, bindCtx.offset);
    expect(bindResult.suggestions.map(s => s.label)).toEqual([
      'actor', 'target', 'interface', 'targetInterface', 'duration', 'by',
    ]);
    expect(bindResult.context?.title).toBe('bind (primitive)');
    expect(bindResult.context?.requiredFields).toEqual(['actor', 'target']);

    const cleaveCtx = withCursor(`${SAMPLE}      - type: cleave\n        |`);
    const cleaveLabels = getYamlCompletions(cleaveCtx.source, cleaveCtx.offset).suggestions.map(s => s.label);
    expect(cleaveLabels).toEqual(['target', 'lesion', 'duration', 'by']);

    const lesionCtx = withCursor(`${SAMPLE}      - type: cleave\n        lesion: |`);
    expect(getYamlCompletions(lesionCtx.source, lesionCtx.offset).suggestions.map(s => s.label))
      .toEqual(['single-strand-break', 'nick', 'double-strand-break']);
  });

  it('resolves dynamic document symbols: actors, copy instances, sites, compartments, interfaces, alignments and references', () => {
    // Actor field includes copy instances (rad51#1..#3)
    const actorField = withCursor(`${SAMPLE}      - type: bind\n        actor: |`);
    const actorLabels = getYamlCompletions(actorField.source, actorField.offset).suggestions.map(s => s.label);
    expect(actorLabels).toEqual(['dna', 'parp1', 'rad51#1', 'rad51#2', 'rad51#3']);

    // Reference field (bind.target) includes both sites and actor instances
    const targetRef = withCursor(`${SAMPLE}      - type: bind\n        actor: parp1\n        target: |`);
    const targetLabels = getYamlCompletions(targetRef.source, targetRef.offset).suggestions.map(s => s.label);
    expect(targetLabels[0]).toBe('dna.lesion');
    expect(targetLabels).toContain('parp1');

    // Site-only field (cleave.target) includes only actor.site
    const siteOnly = withCursor(`${SAMPLE}      - type: cleave\n        target: |`);
    expect(getYamlCompletions(siteOnly.source, siteOnly.offset).suggestions.map(s => s.label))
      .toEqual(['dna.lesion']);

    // Compartment field (translocate.to) resolves declared compartments
    const compField = withCursor(`${SAMPLE}      - type: translocate\n        actor: parp1\n        to: |`);
    expect(getYamlCompletions(compField.source, compField.offset).suggestions.map(s => s.label))
      .toEqual(['nucleus', 'cytoplasm']);

    // Interface field resolves actor's declared interfaces
    const ifaceField = withCursor(`${SAMPLE}      - type: bind\n        actor: parp1\n        interface: |`);
    expect(getYamlCompletions(ifaceField.source, ifaceField.offset).suggestions.map(s => s.label))
      .toEqual(['zinc', 'catalytic']);

    // Alignment field resolves declared alignments
    const alignField = withCursor(`${SAMPLE}      - type: pair\n        alignment: |`);
    expect(getYamlCompletions(alignField.source, alignField.offset).suggestions.map(s => s.label))
      .toEqual(['sister']);

    // References in step flow sequence
    const refField = withCursor(`${SAMPLE}  - id: s2\n    title: Next\n    references: [|]`);
    expect(getYamlCompletions(refField.source, refField.offset).suggestions.map(s => s.label))
      .toEqual(['ref-1']);
  });

  it('supports nested parallel/sequence groups and inline flow maps/sequences', () => {
    const parallelCtx = withCursor(`${SAMPLE}      - parallel:\n          - type: translocate\n            to: cy|`);
    const parallelRes = getYamlCompletions(parallelCtx.source, parallelCtx.offset);
    expect(parallelRes.suggestions.map(s => s.label)).toEqual(['cytoplasm']);

    const flowMapCtx = withCursor(`${SAMPLE}      - { type: bind, actor: par| }`);
    const flowMapRes = getYamlCompletions(flowMapCtx.source, flowMapCtx.offset);
    expect(flowMapRes.suggestions.map(s => s.label)).toEqual(['parp1']);

    const flowCompCtx = withCursor(`schemaVersion: 7\ncompartments: [nu|`);
    const flowCompRes = getYamlCompletions(flowCompCtx.source, flowCompCtx.offset);
    expect(flowCompRes.suggestions.map(s => s.label)).toEqual(['nucleus']);

    const coatSeqCtx = withCursor(`${SAMPLE}      - type: coat\n        actors: [rad|`);
    const coatRes = getYamlCompletions(coatSeqCtx.source, coatSeqCtx.offset);
    expect(coatRes.suggestions.map(s => s.label)).toEqual(['rad51#1', 'rad51#2', 'rad51#3']);
  });

  it('recovers document symbols even when the cursor line is mid-edit with invalid syntax', () => {
    const broken = withCursor(`${SAMPLE}      - type: bind\n        actor: [unclosed\n        target: dna.|`);
    const symbols = extractDocumentSymbols(broken.source, broken.offset);
    expect(symbols.actors.map(a => a.id)).toEqual(['dna', 'parp1', 'rad51']);
    expect(symbols.sites.map(s => s.ref)).toEqual(['dna.lesion']);
  });

  it('suppresses completions inside YAML comments', () => {
    const { source, offset } = withCursor(`${SAMPLE}# actor: |`);
    const result = getYamlCompletions(source, offset);
    expect(result.suggestions).toEqual([]);
    expect(result.autoTrigger).toBe(false);
  });
});

describe('yaml-assist diagnostics and AST line mapping', () => {
  const VALID_BASE = `schemaVersion: 7
mechanism:
  id: demo-repair
  name: Demo repair
compartments: [nucleus]
actors:
  - id: dna
    type: dna
    label: DNA
    compartment: nucleus
    sites:
      - id: lesion
        at: 50
  - id: parp1
    type: protein
    label: PARP1
    compartment: nucleus
steps:
  - id: step-1
    title: Step 1
    actions:
      - type: cleave
        target: dna.lesion
  - id: step-2
    title: Step 2
    actions:
      - type: bind
        actor: parp1
        target: dna.lesion
`;

  it('returns compiled definition and zero diagnostics for valid YAML', () => {
    const result = analyzeYaml(VALID_BASE);
    expect(result.definition?.mechanism.id).toBe('demo-repair');
    expect(result.diagnostics).toEqual([]);
    expect(result.errorText).toBeNull();
  });

  it('maps YAML syntax errors to exact line and column', () => {
    const broken = VALID_BASE.replace('compartments: [nucleus]', 'compartments: [nucleus');
    const result = analyzeYaml(broken);
    expect(result.definition).toBeNull();
    expect(result.diagnostics.length).toBeGreaterThan(0);
    expect(result.diagnostics[0]!.source).toBe('yaml');
    expect(result.diagnostics[0]!.line).toBeGreaterThanOrEqual(5);
    expect(result.diagnostics[0]!.message).not.toContain('\n');
  });

  it('maps validation errors on actor and step action fields to exact lines and token offsets', () => {
    const badLabel = VALID_BASE.replace('label: PARP1', 'label: 123');
    const res1 = analyzeYaml(badLabel);
    expect(res1.definition).toBeNull();
    expect(res1.diagnostics).toHaveLength(1);
    const d1 = res1.diagnostics[0]!;
    expect(d1.source).toBe('validation');
    expect(d1.message).toContain('actors[1].label must be a string');
    expect(d1.line).toBe(16);
    expect(badLabel.slice(d1.startOffset, d1.endOffset)).toBe('123');

    const badTarget = VALID_BASE.replace('        target: dna.lesion\n', '        target: dna.lesion\n').replace(
      '      - type: bind\n        actor: parp1\n        target: dna.lesion',
      '      - type: bind\n        actor: parp1\n        target: ghost-actor',
    );
    const res2 = analyzeYaml(badTarget);
    expect(res2.diagnostics).toHaveLength(1);
    const d2 = res2.diagnostics[0]!;
    expect(d2.message).toContain('steps[1].actions[0].target');
    expect(d2.line).toBe(29);
    expect(badTarget.slice(d2.startOffset, d2.endOffset)).toBe('ghost-actor');
  });

  it('falls back to the containing action node when a required field is missing', () => {
    const missingTarget = VALID_BASE.replace('        target: dna.lesion\n', '');
    const result = analyzeYaml(missingTarget);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]!.message).toContain('steps[0].actions[0].target is required');
    // Line 22 is `- type: cleave`
    expect(result.diagnostics[0]!.line).toBe(22);
  });

  it('maps compile-time state errors (e.g. ligate intact site) to exact action line', () => {
    const badState = VALID_BASE.replace('      - type: cleave', '      - type: ligate');
    const result = analyzeYaml(badState);
    expect(result.definition).toBeNull();
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]!.source).toBe('compile');
    expect(result.diagnostics[0]!.line).toBe(22);
    expect(result.diagnostics[0]!.message).toContain('steps[0].actions[0]');
  });

  it('maps compartment parent errors and parallel conflict errors to their AST lines', () => {
    const badComp = VALID_BASE.replace(
      'compartments: [nucleus]',
      'compartments:\n  - id: nucleus\n    kind: nucleus\n  - id: sub\n    kind: generic\n    parent: missing-parent',
    );
    const compRes = analyzeYaml(badComp);
    expect(compRes.diagnostics).toHaveLength(1);
    expect(compRes.diagnostics[0]!.line).toBe(8);
    expect(compRes.diagnostics[0]!.message).toContain('unknown parent "missing-parent"');

    const conflict = VALID_BASE.replace(
      '      - type: bind\n        actor: parp1\n        target: dna.lesion',
      '      - parallel:\n          - type: activate\n            actor: parp1\n          - type: inhibit\n            actor: parp1',
    );
    const conflictRes = analyzeYaml(conflict);
    expect(conflictRes.diagnostics).toHaveLength(1);
    expect(conflictRes.diagnostics[0]!.source).toBe('compile');
    expect(conflictRes.diagnostics[0]!.line).toBe(27);
    expect(conflictRes.diagnostics[0]!.message).toContain('parallel branches');
  });

  it('computes 1-based cursor line and column accurately', () => {
    expect(cursorPositionAt('abc\ndef\nghi', 0)).toEqual({ line: 1, column: 1 });
    expect(cursorPositionAt('abc\ndef\nghi', 4)).toEqual({ line: 2, column: 1 });
    expect(cursorPositionAt('abc\ndef\nghi', 6)).toEqual({ line: 2, column: 3 });
  });
});
