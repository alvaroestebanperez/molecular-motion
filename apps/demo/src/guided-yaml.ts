import {
  BASE_FIELDS,
  STANDARD_COMPARTMENTS,
  builtinRegistry,
  type ActionRegistry,
} from '@molecular-motion/core';
import {
  isMap,
  isNode,
  isPair,
  isSeq,
  parseDocument,
  type Document,
  type Node,
  type YAMLMap,
  type YAMLSeq,
} from 'yaml';
import { firstLineEnd } from './yaml-assist/cursor';
import { mapField, scalarText } from './yaml-assist/symbols';

export type ActorTypeOption = 'protein' | 'complex' | 'dna' | 'rna' | 'molecule';

export const ACTOR_TYPE_OPTIONS: readonly ActorTypeOption[] = [
  'protein',
  'complex',
  'dna',
  'rna',
  'molecule',
];

export interface ActorDraft {
  id: string;
  label?: string;
  type: ActorTypeOption;
  compartment?: string;
  length?: number;
}

export interface StepDraft {
  id: string;
  title: string;
  summary?: string;
}

export type ActionFieldValue = string | number | boolean | string[] | [number, number] | undefined;

export interface ActionDraft {
  type: string;
  fields: Record<string, ActionFieldValue>;
}

export interface GuidedInsertResult {
  value: string;
  caret: number;
  summary: string;
}

export interface TargetStepInfo {
  index: number;
  id?: string;
  title?: string;
}

const RESERVED_PLAIN_SCALAR = /^(?:true|false|yes|no|on|off|null|~|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)$/i;
const UNSAFE_START = /^[-?:,\[\]{}#&*!|>'"%@`]/;
const UNSAFE_CHARS = /[\r\n\t]|:\s|:$|\s#|['"[\]{}]/;

export function slugifyId(raw: string, fallback = 'item'): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || fallback;
}

export function uniqueId(base: string, existing: Iterable<string>): string {
  const used = new Set(existing);
  const clean = slugifyId(base, 'item');
  if (!used.has(clean)) return clean;
  let counter = 2;
  while (used.has(`${clean}-${counter}`)) counter += 1;
  return `${clean}-${counter}`;
}

export function yamlScalar(value: string): string {
  if (
    !value
    || value.trim() !== value
    || RESERVED_PLAIN_SCALAR.test(value)
    || UNSAFE_START.test(value)
    || UNSAFE_CHARS.test(value)
  ) {
    return JSON.stringify(value);
  }
  return value;
}

function lineStartOf(source: string, offset: number): number {
  const clamped = Math.max(0, Math.min(offset, source.length));
  const prev = source.lastIndexOf('\n', clamped - 1);
  return prev === -1 ? 0 : prev + 1;
}

function indentOfOffset(source: string, offset: number): number {
  const start = lineStartOf(source, offset);
  const match = /^([ ]*)/.exec(source.slice(start));
  return match ? match[1]!.length : 0;
}

function findRootPair(doc: Document.Parsed, key: string): { key: unknown; value: unknown } | undefined {
  if (!isMap(doc.contents)) return undefined;
  return doc.contents.items.find(item => isPair(item) && scalarText(item.key) === key);
}

function nodeEndLineOffset(source: string, node: Node): number {
  const end = node.range?.[1] ?? source.length;
  // Back up over any trailing whitespace/newlines captured in node.range[1]
  let trimmed = Math.min(end, source.length);
  while (trimmed > 0 && (source[trimmed - 1] === '\n' || source[trimmed - 1] === '\r' || source[trimmed - 1] === ' ')) {
    trimmed -= 1;
  }
  return firstLineEnd(source, trimmed);
}

function seqItemIndent(source: string, seq: YAMLSeq, fallbackIndent: number): number {
  const first = seq.items[0];
  if (isNode(first) && first.range) {
    // Find the `-` before first.range[0] on the same line
    const ls = lineStartOf(source, first.range[0]);
    const prefix = source.slice(ls, first.range[0]);
    const dashMatch = /^([ ]*)-/.exec(prefix);
    if (dashMatch) return dashMatch[1]!.length;
    return indentOfOffset(source, first.range[0]);
  }
  return fallbackIndent;
}

function ensureCompartmentDeclared(source: string, compartmentId: string): string {
  const id = compartmentId.trim();
  if (!id) return source;
  const doc = parseDocument(source, { strict: false });
  if (!isMap(doc.contents)) return source;

  const pair = findRootPair(doc, 'compartments');
  const existing = new Set<string>();
  if (pair && isSeq(pair.value)) {
    for (const item of pair.value.items) {
      const itemId = isMap(item) ? scalarText(mapField(item, 'id')) : scalarText(item);
      if (itemId) existing.add(itemId);
    }
  }
  if (existing.has(id)) return source;

  const isStandard = Boolean(STANDARD_COMPARTMENTS[id]);
  const flowEntry = isStandard ? yamlScalar(id) : `{ id: ${yamlScalar(id)}, kind: generic }`;

  if (pair && isSeq(pair.value) && pair.value.range) {
    const seq = pair.value;
    if (seq.flow) {
      const closeBracket = source.lastIndexOf(']', seq.range![1]);
      if (closeBracket !== -1) {
        const prefix = seq.items.length > 0 ? ', ' : '';
        return `${source.slice(0, closeBracket)}${prefix}${flowEntry}${source.slice(closeBracket)}`;
      }
    }
    const itemIndent = seqItemIndent(source, seq, 2);
    const pad = ' '.repeat(itemIndent);
    const blockEntry = isStandard
      ? `${pad}- ${yamlScalar(id)}`
      : `${pad}- id: ${yamlScalar(id)}\n${pad}  kind: generic`;
    const last = seq.items[seq.items.length - 1];
    if (isNode(last)) {
      const insertAt = nodeEndLineOffset(source, last);
      return `${source.slice(0, insertAt)}\n${blockEntry}${source.slice(insertAt)}`;
    }
    const keyNode = isNode(pair.key) ? pair.key : null;
    const insertAt = keyNode?.range ? firstLineEnd(source, keyNode.range[0]) : source.length;
    return `${source.slice(0, insertAt)}\n${blockEntry}${source.slice(insertAt)}`;
  }

  // Insert a new top-level `compartments:` before `actors:` or `steps:`
  const actorsPair = findRootPair(doc, 'actors') ?? findRootPair(doc, 'steps');
  const line = `compartments: [${flowEntry}]`;
  if (actorsPair && isNode(actorsPair.key) && actorsPair.key.range) {
    const insertAt = lineStartOf(source, actorsPair.key.range[0]);
    return `${source.slice(0, insertAt)}${line}\n\n${source.slice(insertAt)}`;
  }
  const suffix = source.endsWith('\n') || source.length === 0 ? '' : '\n';
  return `${source}${suffix}${line}\n`;
}

export function formatActorYaml(input: ActorDraft, itemIndent = 2): string {
  const pad = ' '.repeat(itemIndent);
  const prop = ' '.repeat(itemIndent + 2);
  const lines = [
    `${pad}- id: ${yamlScalar(slugifyId(input.id, 'actor'))}`,
    `${prop}type: ${input.type}`,
  ];
  const label = input.label?.trim();
  if (label) lines.push(`${prop}label: ${yamlScalar(label)}`);
  const compartment = input.compartment?.trim();
  if (compartment) lines.push(`${prop}compartment: ${yamlScalar(compartment)}`);
  if ((input.type === 'dna' || input.type === 'rna') && input.length && Number.isInteger(input.length) && input.length >= 1) {
    lines.push(`${prop}nucleic: { length: ${input.length} }`);
  }
  return lines.join('\n');
}

export function insertActorIntoYaml(source: string, input: ActorDraft): GuidedInsertResult {
  const id = slugifyId(input.id, 'actor');
  const withComp = input.compartment?.trim()
    ? ensureCompartmentDeclared(source, input.compartment.trim())
    : source;

  const doc = parseDocument(withComp, { strict: false });
  const actorsPair = findRootPair(doc, 'actors');

  if (actorsPair && isSeq(actorsPair.value)) {
    const seq = actorsPair.value;
    const indent = seq.flow ? 2 : seqItemIndent(withComp, seq, 2);
    const block = formatActorYaml({ ...input, id }, indent);

    if (seq.flow && seq.range) {
      if (seq.items.length === 0) {
        const before = withComp.slice(0, seq.range[0]).replace(/[ ]+$/, '');
        const after = withComp.slice(seq.range[1]);
        const value = `${before}\n${block}${after}`;
        return { value, caret: before.length + 1, summary: `Inserted actor "${id}".` };
      }
      const closeBracket = withComp.lastIndexOf(']', seq.range[1]);
      if (closeBracket !== -1) {
        const parts = [`id: ${yamlScalar(id)}`, `type: ${input.type}`];
        if (input.label?.trim()) parts.push(`label: ${yamlScalar(input.label.trim())}`);
        if (input.compartment?.trim()) parts.push(`compartment: ${yamlScalar(input.compartment.trim())}`);
        if ((input.type === 'dna' || input.type === 'rna') && input.length && input.length >= 1) {
          parts.push(`nucleic: { length: ${input.length} }`);
        }
        const flowItem = `, { ${parts.join(', ')} }`;
        const value = `${withComp.slice(0, closeBracket)}${flowItem}${withComp.slice(closeBracket)}`;
        return { value, caret: closeBracket + flowItem.length, summary: `Inserted actor "${id}".` };
      }
    }

    const last = seq.items[seq.items.length - 1];
    if (isNode(last)) {
      const insertAt = nodeEndLineOffset(withComp, last);
      const value = `${withComp.slice(0, insertAt)}\n\n${block}${withComp.slice(insertAt)}`;
      return { value, caret: insertAt + 2, summary: `Inserted actor "${id}".` };
    }
  }

  const block = formatActorYaml({ ...input, id }, 2);
  if (actorsPair && isNode(actorsPair.key) && actorsPair.key.range) {
    const insertAt = firstLineEnd(withComp, actorsPair.key.range[0]);
    const value = `${withComp.slice(0, insertAt)}\n${block}${withComp.slice(insertAt)}`;
    return { value, caret: insertAt + 1, summary: `Inserted actor "${id}".` };
  }

  const stepsPair = findRootPair(doc, 'steps');
  if (stepsPair && isNode(stepsPair.key) && stepsPair.key.range) {
    const insertAt = lineStartOf(withComp, stepsPair.key.range[0]);
    const section = `actors:\n${block}\n\n`;
    const value = `${withComp.slice(0, insertAt)}${section}${withComp.slice(insertAt)}`;
    return { value, caret: insertAt + 'actors:\n'.length, summary: `Inserted actor "${id}".` };
  }

  const sep = withComp.trim().length === 0 ? '' : withComp.endsWith('\n') ? '\n' : '\n\n';
  const prefix = `${withComp}${sep}actors:\n`;
  const value = `${prefix}${block}\n`;
  return { value, caret: prefix.length, summary: `Inserted actor "${id}".` };
}

export function extractStepIds(source: string): string[] {
  const doc = parseDocument(source, { strict: false });
  const pair = findRootPair(doc, 'steps');
  if (!pair || !isSeq(pair.value)) return [];
  const ids: string[] = [];
  for (const item of pair.value.items) {
    if (!isMap(item)) continue;
    const id = scalarText(mapField(item, 'id'));
    if (id) ids.push(id);
  }
  return ids;
}

export function formatStepYaml(input: StepDraft, itemIndent = 2): { text: string; actionsCaretOffset: number } {
  const pad = ' '.repeat(itemIndent);
  const prop = ' '.repeat(itemIndent + 2);
  const id = slugifyId(input.id || input.title, 'step');
  const title = input.title.trim() || id;
  const lines = [
    `${pad}- id: ${yamlScalar(id)}`,
    `${prop}title: ${yamlScalar(title)}`,
  ];
  const summary = input.summary?.trim();
  if (summary) lines.push(`${prop}summary: ${yamlScalar(summary)}`);
  const actionsLine = `${prop}actions: []`;
  lines.push(actionsLine);
  const text = lines.join('\n');
  // Position cursor right inside `actions: [|]`
  const actionsCaretOffset = text.length - 1;
  return { text, actionsCaretOffset };
}

export function insertStepIntoYaml(source: string, input: StepDraft): GuidedInsertResult {
  const id = slugifyId(input.id || input.title, 'step');
  const doc = parseDocument(source, { strict: false });
  const stepsPair = findRootPair(doc, 'steps');

  if (stepsPair && isSeq(stepsPair.value)) {
    const seq = stepsPair.value;
    const indent = seq.flow ? 2 : seqItemIndent(source, seq, 2);
    const { text: block, actionsCaretOffset } = formatStepYaml({ ...input, id }, indent);

    if (seq.flow && seq.range && seq.items.length === 0) {
      const before = source.slice(0, seq.range[0]).replace(/[ ]+$/, '');
      const after = source.slice(seq.range[1]);
      const value = `${before}\n${block}${after}`;
      return { value, caret: before.length + 1 + actionsCaretOffset, summary: `Inserted step "${id}".` };
    }

    const last = seq.items[seq.items.length - 1];
    if (isNode(last)) {
      const insertAt = nodeEndLineOffset(source, last);
      const value = `${source.slice(0, insertAt)}\n\n${block}${source.slice(insertAt)}`;
      return { value, caret: insertAt + 2 + actionsCaretOffset, summary: `Inserted step "${id}".` };
    }
  }

  const { text: block, actionsCaretOffset } = formatStepYaml({ ...input, id }, 2);
  if (stepsPair && isNode(stepsPair.key) && stepsPair.key.range) {
    const insertAt = firstLineEnd(source, stepsPair.key.range[0]);
    const value = `${source.slice(0, insertAt)}\n${block}${source.slice(insertAt)}`;
    return { value, caret: insertAt + 1 + actionsCaretOffset, summary: `Inserted step "${id}".` };
  }

  const sep = source.trim().length === 0 ? '' : source.endsWith('\n') ? '\n' : '\n\n';
  const prefix = `${source}${sep}steps:\n`;
  const value = `${prefix}${block}\n`;
  return { value, caret: prefix.length + actionsCaretOffset, summary: `Inserted step "${id}".` };
}

function stepItemsFromDoc(doc: Document.Parsed): { seq: YAMLSeq; maps: YAMLMap[] } | null {
  const pair = findRootPair(doc, 'steps');
  if (!pair || !isSeq(pair.value) || pair.value.items.length === 0) return null;
  const maps = pair.value.items.filter((item): item is YAMLMap => isMap(item));
  if (maps.length === 0) return null;
  return { seq: pair.value, maps };
}

function resolveStepIndex(source: string, maps: YAMLMap[], cursorOffset: number): number {
  const clamped = Math.max(0, Math.min(cursorOffset, source.length));
  for (let i = 0; i < maps.length; i++) {
    const step = maps[i]!;
    if (!step.range) continue;
    const start = lineStartOf(source, step.range[0]);
    const nextStep = maps[i + 1];
    const boundary = nextStep?.range
      ? lineStartOf(source, nextStep.range[0])
      : nodeEndLineOffset(source, step) + 1;
    if (clamped >= start && clamped < boundary) return i;
  }
  return maps.length - 1;
}

export function detectTargetStep(source: string, cursorOffset: number): TargetStepInfo | null {
  const doc = parseDocument(source, { strict: false });
  const steps = stepItemsFromDoc(doc);
  if (!steps) return null;
  const index = resolveStepIndex(source, steps.maps, cursorOffset);
  const map = steps.maps[index]!;
  return {
    index,
    id: scalarText(mapField(map, 'id')),
    title: scalarText(mapField(map, 'title')),
  };
}

function formatFieldValue(value: ActionFieldValue): string | null {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
  if (Array.isArray(value)) {
    if (value.length === 0) return null;
    if (value.every(item => typeof item === 'number')) {
      return `[${value.join(', ')}]`;
    }
    return `[${value.map(item => yamlScalar(String(item))).join(', ')}]`;
  }
  const trimmed = value.trim();
  return trimmed ? yamlScalar(trimmed) : null;
}

function orderedActionEntries(
  draft: ActionDraft,
  registry: ActionRegistry,
): [string, string][] {
  const def = registry.get(draft.type);
  const orderedKeys: string[] = [];
  if (def) {
    const req = Object.entries(def.fields).filter(([, spec]) => spec.required).map(([k]) => k);
    const opt = Object.entries(def.fields).filter(([, spec]) => !spec.required).map(([k]) => k);
    orderedKeys.push(...req, ...opt, ...Object.keys(BASE_FIELDS));
  }
  for (const key of Object.keys(draft.fields)) {
    if (!orderedKeys.includes(key)) orderedKeys.push(key);
  }
  const entries: [string, string][] = [['type', yamlScalar(draft.type)]];
  for (const key of orderedKeys) {
    if (key === 'type') continue;
    const formatted = formatFieldValue(draft.fields[key]);
    if (formatted !== null) entries.push([key, formatted]);
  }
  return entries;
}

export function formatActionYaml(
  draft: ActionDraft,
  itemIndent = 6,
  registry: ActionRegistry = builtinRegistry,
): string {
  const pad = ' '.repeat(itemIndent);
  const prop = ' '.repeat(itemIndent + 2);
  const entries = orderedActionEntries(draft, registry);
  return entries
    .map(([key, val], index) => `${index === 0 ? `${pad}- ` : prop}${key}: ${val}`)
    .join('\n');
}

function formatInlineActionYaml(draft: ActionDraft, registry: ActionRegistry): string {
  const entries = orderedActionEntries(draft, registry);
  return `{ ${entries.map(([key, val]) => `${key}: ${val}`).join(', ')} }`;
}

export function insertActionIntoYaml(
  source: string,
  cursorOffset: number,
  draft: ActionDraft,
  registry: ActionRegistry = builtinRegistry,
): GuidedInsertResult {
  const doc = parseDocument(source, { strict: false });
  const steps = stepItemsFromDoc(doc);

  if (!steps) {
    const withStep = insertStepIntoYaml(source, { id: 'step-1', title: 'Step 1' });
    return insertActionIntoYaml(withStep.value, withStep.caret, draft, registry);
  }

  const targetIndex = resolveStepIndex(source, steps.maps, cursorOffset);
  const stepMap = steps.maps[targetIndex]!;
  const stepLabel = scalarText(mapField(stepMap, 'title')) || scalarText(mapField(stepMap, 'id')) || `step ${targetIndex + 1}`;

  const stepItemIndent = seqItemIndent(source, steps.seq, 2);
  const stepPropIndent = stepItemIndent + 2;
  const defaultActionIndent = stepPropIndent + 2;

  const actionsPair = stepMap.items.find(item => isPair(item) && scalarText(item.key) === 'actions');

  if (actionsPair && isSeq(actionsPair.value)) {
    const seq = actionsPair.value;
    if (seq.flow && seq.range) {
      if (seq.items.length === 0) {
        const block = formatActionYaml(draft, defaultActionIndent, registry);
        const before = source.slice(0, seq.range[0]).replace(/[ ]+$/, '');
        const after = source.slice(seq.range[1]);
        const value = `${before}\n${block}${after}`;
        const caret = before.length + 1 + block.length;
        return { value, caret, summary: `Inserted "${draft.type}" action into "${stepLabel}".` };
      }
      const closeBracket = source.lastIndexOf(']', seq.range[1]);
      if (closeBracket !== -1) {
        const inline = `, ${formatInlineActionYaml(draft, registry)}`;
        const value = `${source.slice(0, closeBracket)}${inline}${source.slice(closeBracket)}`;
        return { value, caret: closeBracket + inline.length, summary: `Inserted "${draft.type}" action into "${stepLabel}".` };
      }
    }

    const actionIndent = seqItemIndent(source, seq, defaultActionIndent);
    const block = formatActionYaml(draft, actionIndent, registry);
    const lastAction = seq.items[seq.items.length - 1];
    if (isNode(lastAction)) {
      const insertAt = nodeEndLineOffset(source, lastAction);
      const value = `${source.slice(0, insertAt)}\n${block}${source.slice(insertAt)}`;
      return { value, caret: insertAt + 1 + block.length, summary: `Inserted "${draft.type}" action into "${stepLabel}".` };
    }
  }

  const block = formatActionYaml(draft, defaultActionIndent, registry);
  if (actionsPair && isNode(actionsPair.key) && actionsPair.key.range) {
    const insertAt = firstLineEnd(source, actionsPair.key.range[0]);
    const value = `${source.slice(0, insertAt)}\n${block}${source.slice(insertAt)}`;
    return { value, caret: insertAt + 1 + block.length, summary: `Inserted "${draft.type}" action into "${stepLabel}".` };
  }

  const insertAt = nodeEndLineOffset(source, stepMap);
  const actionsSection = `\n${' '.repeat(stepPropIndent)}actions:\n${block}`;
  const value = `${source.slice(0, insertAt)}${actionsSection}${source.slice(insertAt)}`;
  return { value, caret: insertAt + actionsSection.length, summary: `Inserted "${draft.type}" action into "${stepLabel}".` };
}
