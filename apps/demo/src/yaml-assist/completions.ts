import {
  BASE_FIELDS,
  COMPARTMENT_KINDS,
  STANDARD_COMPARTMENTS,
  builtinRegistry,
  type ActionDefinition,
  type ActionRegistry,
  type FieldSpec,
} from '@molecular-motion/core';
import { cursorPositionAt, lineOffsets } from './cursor';
import {
  BLOCK_COLLECTION_KEYS,
  FALLBACK_DESCRIPTIONS,
  INLINE_ARRAY_KEYS,
  getSchemaCatalog,
  type SchemaCatalog,
  type SchemaObjectMeta,
} from './schema-index';
import { extractDocumentSymbols } from './symbols';
import type { CompletionResult, DocumentSymbols, YamlContextHelp, YamlSuggestion } from './types';

interface StackFrame {
  /** Key name that introduced this block (e.g. 'actors', 'actions', 'initial'). */
  key?: string;
  /** Whether this frame represents a sequence item (an entry under `- `). */
  isSeqItem: boolean;
  /** Indentation of the parent key or sequence dash. */
  indent: number;
  /** Expected indentation of map keys inside this frame. */
  contentIndent: number;
  /** Sibling keys seen in this map. */
  mapKeys: Set<string>;
  /** Scalar key/value pairs seen in this map (e.g. type -> 'bind'). */
  mapValues: Record<string, string>;
}

interface ParsedBlockLine {
  indent: number;
  isSeq: boolean;
  dashIndent: number;
  contentIndent: number;
  key?: string;
  value?: string;
  hasColon: boolean;
  isBlockScalar: boolean;
}

function stripInlineComment(text: string): string {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quote) {
      if (ch === '\\' && quote === '"') { i += 1; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '#' && (i === 0 || /\s/.test(text[i - 1]!))) return text.slice(0, i);
  }
  return text;
}

function isInsideComment(linePrefix: string): boolean {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < linePrefix.length; i++) {
    const ch = linePrefix[i]!;
    if (quote) {
      if (ch === '\\' && quote === '"') { i += 1; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '#' && (i === 0 || /\s/.test(linePrefix[i - 1]!))) return true;
  }
  return false;
}

function unquoteScalar(raw: string): string {
  const trimmed = raw.trim();
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function findUnquotedColon(text: string): number {
  let quote: '"' | "'" | null = null;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quote) {
      if (ch === '\\' && quote === '"') { i += 1; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '[' || ch === '{') { depth += 1; continue; }
    if (ch === ']' || ch === '}') { depth = Math.max(0, depth - 1); continue; }
    if (ch === ':' && depth === 0) {
      const next = text[i + 1];
      if (next === undefined || /\s/.test(next)) return i;
    }
  }
  return -1;
}

function parseBlockLine(rawLine: string): ParsedBlockLine | null {
  const clean = stripInlineComment(rawLine);
  if (!clean.trim()) return null;
  const indentMatch = /^(\s*)/.exec(clean)!;
  const indent = indentMatch[1]!.length;
  let rest = clean.slice(indent);
  let isSeq = false;
  let contentIndent = indent;

  const seqMatch = /^-(\s+|$)/.exec(rest);
  if (seqMatch) {
    isSeq = true;
    rest = rest.slice(seqMatch[0].length);
    contentIndent = indent + (seqMatch[0].length || 2);
  }

  const colonIndex = findUnquotedColon(rest);
  if (colonIndex !== -1) {
    const key = unquoteScalar(rest.slice(0, colonIndex));
    const value = rest.slice(colonIndex + 1).trim();
    const isBlockScalar = /^[|>][+-]?\d*$/.test(value);
    return { indent, isSeq, dashIndent: indent, contentIndent, key, value, hasColon: true, isBlockScalar };
  }

  return { indent, isSeq, dashIndent: indent, contentIndent, value: rest.trim(), hasColon: false, isBlockScalar: false };
}

function parseFlowMapEntries(flowText: string): Record<string, string> {
  const entries: Record<string, string> = {};
  const parts = flowText.split(',');
  for (const part of parts) {
    const colon = findUnquotedColon(part);
    if (colon === -1) continue;
    const key = unquoteScalar(part.slice(0, colon));
    const val = unquoteScalar(part.slice(colon + 1));
    if (key) entries[key] = val;
  }
  return entries;
}

interface CursorAnalysis {
  /** Semantic path of keys from root down to the enclosing object/array (sequence items use '[]'). */
  path: string[];
  mode: 'key' | 'value' | 'seq-item' | 'none';
  key?: string;
  prefix: string;
  replaceFrom: number;
  replaceTo: number;
  inFlow: boolean;
  /** Whether the line already has a colon right after replaceTo. */
  hasTrailingColon: boolean;
  /** Sibling keys already present in the current map. */
  siblingKeys: Set<string>;
  /** Sibling key->value pairs in the current map (e.g. type: 'bind', actor: 'parp1'). */
  siblingValues: Record<string, string>;
  /** Indentation (spaces) for child lines when inserting block snippets. */
  mapIndent: number;
  /** Whether auto-triggering popup on typing makes sense in this position. */
  autoTrigger: boolean;
}

function buildBlockContext(lines: string[], cursorLineIndex: number, targetIndent: number, isSeqLine: boolean): {
  path: string[];
  siblingKeys: Set<string>;
  siblingValues: Record<string, string>;
  mapIndent: number;
} {
  const stack: StackFrame[] = [
    { isSeqItem: false, indent: -1, contentIndent: 0, mapKeys: new Set(), mapValues: {} },
  ];
  let blockScalarIndent: number | null = null;

  for (let i = 0; i < cursorLineIndex; i++) {
    const rawLine = lines[i]!;
    if (blockScalarIndent !== null) {
      if (!rawLine.trim()) continue;
      const lineIndent = /^(\s*)/.exec(rawLine)![1]!.length;
      if (lineIndent > blockScalarIndent) continue;
      blockScalarIndent = null;
    }

    const parsed = parseBlockLine(rawLine);
    if (!parsed) continue;

    if (parsed.isSeq) {
      while (stack.length > 1) {
        const top = stack[stack.length - 1]!;
        if (top.indent > parsed.dashIndent) {
          stack.pop();
        } else if (top.isSeqItem && top.indent === parsed.dashIndent) {
          stack.pop();
        } else {
          break;
        }
      }
      const itemFrame: StackFrame = {
        isSeqItem: true,
        indent: parsed.dashIndent,
        contentIndent: parsed.contentIndent,
        mapKeys: new Set(),
        mapValues: {},
      };
      stack.push(itemFrame);
      if (parsed.hasColon && parsed.key) {
        itemFrame.mapKeys.add(parsed.key);
        if (parsed.value && !parsed.isBlockScalar) {
          itemFrame.mapValues[parsed.key] = unquoteScalar(parsed.value);
        }
        if (parsed.isBlockScalar) {
          blockScalarIndent = parsed.contentIndent;
        } else if (!parsed.value) {
          stack.push({
            key: parsed.key,
            isSeqItem: false,
            indent: parsed.contentIndent,
            contentIndent: parsed.contentIndent + 2,
            mapKeys: new Set(),
            mapValues: {},
          });
        }
      }
    } else if (parsed.hasColon && parsed.key) {
      while (stack.length > 1) {
        const top = stack[stack.length - 1]!;
        if (top.isSeqItem) {
          if (parsed.indent < top.contentIndent) stack.pop();
          else break;
        } else if (top.indent >= parsed.indent) {
          stack.pop();
        } else {
          break;
        }
      }
      const currentMap = stack[stack.length - 1]!;
      currentMap.mapKeys.add(parsed.key);
      if (parsed.value && !parsed.isBlockScalar) {
        currentMap.mapValues[parsed.key] = unquoteScalar(parsed.value);
      }
      if (parsed.isBlockScalar) {
        blockScalarIndent = parsed.indent;
      } else if (!parsed.value) {
        stack.push({
          key: parsed.key,
          isSeqItem: false,
          indent: parsed.indent,
          contentIndent: parsed.indent + 2,
          mapKeys: new Set(),
          mapValues: {},
        });
      }
    }
  }

  while (stack.length > 1) {
    const top = stack[stack.length - 1]!;
    if (isSeqLine) {
      if (top.indent > targetIndent) stack.pop();
      else if (top.isSeqItem && top.indent === targetIndent) stack.pop();
      else break;
    } else if (top.isSeqItem) {
      if (targetIndent < top.contentIndent) stack.pop();
      else break;
    } else {
      if (top.indent >= targetIndent) stack.pop();
      else break;
    }
  }

  const activeFrame = stack[stack.length - 1]!;
  const mapIndent = isSeqLine ? targetIndent + 2 : Math.max(0, targetIndent);

  const siblingKeys = new Set<string>(isSeqLine ? [] : activeFrame.mapKeys);
  const siblingValues: Record<string, string> = isSeqLine ? {} : { ...activeFrame.mapValues };

  const scanIndent = isSeqLine ? targetIndent + 2 : targetIndent;
  for (let i = cursorLineIndex + 1; i < lines.length; i++) {
    const parsed = parseBlockLine(lines[i]!);
    if (!parsed) continue;
    if (parsed.isSeq && parsed.dashIndent <= (isSeqLine ? targetIndent : Math.max(0, scanIndent - 1))) break;
    if (!parsed.isSeq && parsed.indent < scanIndent) break;
    if (!parsed.isSeq && parsed.indent === scanIndent && parsed.hasColon && parsed.key) {
      siblingKeys.add(parsed.key);
      if (parsed.value && !parsed.isBlockScalar) siblingValues[parsed.key] = unquoteScalar(parsed.value);
    }
  }

  const path: string[] = [];
  for (const frame of stack) {
    if (frame.key) path.push(frame.key);
    if (frame.isSeqItem) path.push('[]');
  }
  if (isSeqLine) path.push('[]');

  return { path, siblingKeys, siblingValues, mapIndent };
}

function analyzeCursor(source: string, offset: number): CursorAnalysis {
  const clamped = Math.max(0, Math.min(offset, source.length));
  const lines = source.split('\n');
  const { line } = cursorPositionAt(source, clamped);
  const lineIndex = line - 1;
  const { start: lineStart, end: lineEnd } = lineOffsets(source, line);
  const fullLine = source.slice(lineStart, lineEnd);
  const linePrefix = source.slice(lineStart, clamped);
  const lineSuffix = source.slice(clamped, lineEnd);

  const empty: CursorAnalysis = {
    path: [],
    mode: 'none',
    prefix: '',
    replaceFrom: clamped,
    replaceTo: clamped,
    inFlow: false,
    hasTrailingColon: false,
    siblingKeys: new Set(),
    siblingValues: {},
    mapIndent: 0,
    autoTrigger: false,
  };

  if (isInsideComment(linePrefix)) return empty;

  const indent = /^(\s*)/.exec(linePrefix)![1]!.length;
  const afterIndent = linePrefix.slice(indent);
  const seqMatch = /^-(\s+|$)/.exec(afterIndent);
  const isSeqLine = Boolean(seqMatch);
  const contentStartInLine = indent + (seqMatch ? seqMatch[0].length : 0);
  const contentPrefix = linePrefix.slice(contentStartInLine);

  const blockCtx = buildBlockContext(lines, lineIndex, indent, isSeqLine);

  let openBrace = -1;
  let openBracket = -1;
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < contentPrefix.length; i++) {
    const ch = contentPrefix[i]!;
    if (quote) {
      if (ch === '\\' && quote === '"') { i += 1; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '{') openBrace = i;
    else if (ch === '}') openBrace = -1;
    else if (ch === '[') openBracket = i;
    else if (ch === ']') openBracket = -1;
  }

  // Case 1: Inside flow map `{ ...`
  if (openBrace > openBracket) {
    const beforeBrace = contentPrefix.slice(0, openBrace);
    const outerColon = findUnquotedColon(beforeBrace);
    const outerKey = outerColon !== -1 ? unquoteScalar(beforeBrace.slice(0, outerColon)) : undefined;
    const path = outerKey ? [...blockCtx.path, outerKey] : blockCtx.path;

    const insideBrace = contentPrefix.slice(openBrace + 1);
    const restOfBrace = lineSuffix.split('}')[0] ?? '';
    const fullInsideBrace = insideBrace + restOfBrace;
    const flowValues = parseFlowMapEntries(fullInsideBrace);
    const siblingKeys = new Set(Object.keys(flowValues));

    const lastComma = insideBrace.lastIndexOf(',');
    const segment = lastComma === -1 ? insideBrace : insideBrace.slice(lastComma + 1);
    const segmentStart = lineStart + contentStartInLine + openBrace + 1 + (lastComma === -1 ? 0 : lastComma + 1);
    const colon = findUnquotedColon(segment);

    if (colon !== -1) {
      const key = unquoteScalar(segment.slice(0, colon));
      const rawVal = segment.slice(colon + 1);
      const leadingSpaces = /^(\s*)/.exec(rawVal)![1]!.length;
      const prefix = rawVal.slice(leadingSpaces);
      const replaceFrom = segmentStart + colon + 1 + leadingSpaces;
      const tokenRest = /^[^\s,}\]]*/.exec(lineSuffix)?.[0] ?? '';
      return {
        path,
        mode: 'value',
        key,
        prefix,
        replaceFrom,
        replaceTo: clamped + tokenRest.length,
        inFlow: true,
        hasTrailingColon: false,
        siblingKeys,
        siblingValues: flowValues,
        mapIndent: blockCtx.mapIndent,
        autoTrigger: true,
      };
    }

    const leadingSpaces = /^(\s*)/.exec(segment)![1]!.length;
    const prefix = segment.slice(leadingSpaces);
    const replaceFrom = segmentStart + leadingSpaces;
    const tokenRest = /^[a-zA-Z0-9_-]*/.exec(lineSuffix)?.[0] ?? '';
    const hasTrailingColon = lineSuffix.slice(tokenRest.length).trimStart().startsWith(':');
    return {
      path,
      mode: 'key',
      prefix,
      replaceFrom,
      replaceTo: clamped + tokenRest.length,
      inFlow: true,
      hasTrailingColon,
      siblingKeys,
      siblingValues: flowValues,
      mapIndent: blockCtx.mapIndent,
      autoTrigger: prefix.length > 0,
    };
  }

  // Case 2: Inside flow sequence `[ ...`
  if (openBracket > openBrace) {
    const beforeBracket = contentPrefix.slice(0, openBracket);
    const outerColon = findUnquotedColon(beforeBracket);
    const outerKey = outerColon !== -1 ? unquoteScalar(beforeBracket.slice(0, outerColon)) : undefined;
    const insideBracket = contentPrefix.slice(openBracket + 1);
    const lastComma = insideBracket.lastIndexOf(',');
    const segment = lastComma === -1 ? insideBracket : insideBracket.slice(lastComma + 1);
    const leadingSpaces = /^(\s*)/.exec(segment)![1]!.length;
    const prefix = segment.slice(leadingSpaces);
    const replaceFrom = lineStart + contentStartInLine + openBracket + 1 + (lastComma === -1 ? 0 : lastComma + 1) + leadingSpaces;
    const tokenRest = /^[^\s,\]]*/.exec(lineSuffix)?.[0] ?? '';
    return {
      path: blockCtx.path,
      mode: 'value',
      key: outerKey,
      prefix,
      replaceFrom,
      replaceTo: clamped + tokenRest.length,
      inFlow: true,
      hasTrailingColon: false,
      siblingKeys: blockCtx.siblingKeys,
      siblingValues: blockCtx.siblingValues,
      mapIndent: blockCtx.mapIndent,
      autoTrigger: true,
    };
  }

  // Case 3: Block `key: value` on the current line
  const colon = findUnquotedColon(contentPrefix);
  if (colon !== -1) {
    const key = unquoteScalar(contentPrefix.slice(0, colon));
    const rawVal = contentPrefix.slice(colon + 1);
    const leadingSpaces = /^(\s*)/.exec(rawVal)![1]!.length;
    const prefix = rawVal.slice(leadingSpaces);
    const replaceFrom = lineStart + contentStartInLine + colon + 1 + leadingSpaces;
    const tokenRest = /^[^\s#]*/.exec(lineSuffix)?.[0] ?? '';
    const hasSpaceAfterColon = rawVal.length > 0 && /\s/.test(rawVal[0]!);
    return {
      path: blockCtx.path,
      mode: 'value',
      key,
      prefix,
      replaceFrom,
      replaceTo: clamped + tokenRest.length,
      inFlow: false,
      hasTrailingColon: false,
      siblingKeys: blockCtx.siblingKeys,
      siblingValues: blockCtx.siblingValues,
      mapIndent: blockCtx.mapIndent,
      autoTrigger: hasSpaceAfterColon,
    };
  }

  // Case 4: Block key or sequence item on the current line
  const tokenStartOffset = lineStart + contentStartInLine;
  const prefix = contentPrefix.trimStart();
  const extraLeading = contentPrefix.length - prefix.length;
  const replaceFrom = tokenStartOffset + extraLeading;
  const tokenRest = /^[a-zA-Z0-9_.-]*/.exec(lineSuffix)?.[0] ?? '';
  const hasTrailingColon = lineSuffix.slice(tokenRest.length).trimStart().startsWith(':');

  const fullColon = findUnquotedColon(fullLine.slice(contentStartInLine));
  const mode: CursorAnalysis['mode'] = isSeqLine && fullColon === -1 ? 'seq-item' : 'key';

  return {
    path: blockCtx.path,
    mode,
    prefix,
    replaceFrom,
    replaceTo: clamped + tokenRest.length,
    inFlow: false,
    hasTrailingColon,
    siblingKeys: blockCtx.siblingKeys,
    siblingValues: blockCtx.siblingValues,
    mapIndent: blockCtx.mapIndent,
    autoTrigger: prefix.length >= 1,
  };
}

// ---- Path Classification ----

type SemanticContext =
  | { kind: 'root' }
  | { kind: 'mechanism' }
  | { kind: 'reference' }
  | { kind: 'compartment' }
  | { kind: 'actor' }
  | { kind: 'actor-initial' }
  | { kind: 'actor-initial-nucleic' }
  | { kind: 'strand-range' }
  | { kind: 'interval' }
  | { kind: 'actor-nucleic' }
  | { kind: 'actor-nucleic-strands' }
  | { kind: 'actor-nucleic-strand' }
  | { kind: 'actor-interface' }
  | { kind: 'actor-footprint' }
  | { kind: 'point' }
  | { kind: 'site' }
  | { kind: 'alignment' }
  | { kind: 'alignment-side' }
  | { kind: 'step' }
  | { kind: 'step-focus' }
  | { kind: 'step-annotation' }
  | { kind: 'action' }
  | { kind: 'scalar-list'; ownerKey: string; parent: SemanticContext }
  | { kind: 'unknown' };

function isActionPath(path: string[]): boolean {
  if (path.length < 4) return false;
  if (path[0] !== 'steps' || path[1] !== '[]' || path[2] !== 'actions' || path[3] !== '[]') return false;
  for (let i = 4; i < path.length; i += 2) {
    if ((path[i] !== 'sequence' && path[i] !== 'parallel') || path[i + 1] !== '[]') return false;
  }
  return true;
}

function classifyPath(path: string[]): SemanticContext {
  const joined = path.join('.');
  if (path.length === 0) return { kind: 'root' };
  if (joined === 'mechanism') return { kind: 'mechanism' };
  if (joined === 'mechanism.references.[]') return { kind: 'scalar-list', ownerKey: 'references', parent: { kind: 'mechanism' } };
  if (joined === 'references.[]') return { kind: 'reference' };
  if (joined === 'compartments.[]') return { kind: 'compartment' };
  if (joined === 'actors.[]') return { kind: 'actor' };
  if (joined === 'actors.[].position' || joined === 'actors.[].sites.[].position') return { kind: 'point' };
  if (joined === 'actors.[].sites.[]') return { kind: 'site' };
  if (joined === 'actors.[].interfaces.[]') return { kind: 'actor-interface' };
  if (joined === 'actors.[].footprint') return { kind: 'actor-footprint' };
  if (joined === 'actors.[].nucleic') return { kind: 'actor-nucleic' };
  if (joined === 'actors.[].nucleic.strands') return { kind: 'actor-nucleic-strands' };
  if (joined === 'actors.[].nucleic.strands.top' || joined === 'actors.[].nucleic.strands.bottom') return { kind: 'actor-nucleic-strand' };
  if (joined === 'actors.[].initial') return { kind: 'actor-initial' };
  if (joined === 'actors.[].initial.nucleic') return { kind: 'actor-initial-nucleic' };
  if (joined === 'actors.[].initial.nucleic.missing.[]' || joined === 'actors.[].initial.nucleic.nascent.[]') return { kind: 'strand-range' };
  if (joined === 'actors.[].initial.nucleic.open.[]' || joined === 'actors.[].initial.nucleic.excised.[]') return { kind: 'interval' };
  if (joined === 'alignments.[]') return { kind: 'alignment' };
  if (joined === 'alignments.[].between.[]') return { kind: 'scalar-list', ownerKey: 'between', parent: { kind: 'alignment' } };
  if (joined === 'alignments.[].a' || joined === 'alignments.[].b') return { kind: 'alignment-side' };
  if (joined === 'steps.[]') return { kind: 'step' };
  if (joined === 'steps.[].references.[]') return { kind: 'scalar-list', ownerKey: 'references', parent: { kind: 'step' } };
  if (joined === 'steps.[].focus') return { kind: 'step-focus' };
  if (joined === 'steps.[].focus.actors.[]') return { kind: 'scalar-list', ownerKey: 'actors', parent: { kind: 'step-focus' } };
  if (joined === 'steps.[].annotations.[]') return { kind: 'step-annotation' };
  if (isActionPath(path)) return { kind: 'action' };
  if (path.length >= 6 && path[path.length - 1] === '[]' && isActionPath(path.slice(0, -2))) {
    return { kind: 'scalar-list', ownerKey: path[path.length - 2]!, parent: { kind: 'action' } };
  }
  return { kind: 'unknown' };
}

// ---- Suggestion builders ----

function keyInsertText(key: string, analysis: CursorAnalysis, isCollection?: boolean): string {
  if (analysis.hasTrailingColon) return key;
  if (analysis.inFlow) return `${key}: `;
  if (isCollection && BLOCK_COLLECTION_KEYS.has(key) && !INLINE_ARRAY_KEYS.has(key)) {
    const childIndent = ' '.repeat(analysis.mapIndent + 2);
    if (key === 'actors' || key === 'sites' || key === 'steps' || key === 'actions' || key === 'sequence' || key === 'parallel' || key === 'alignments' || key === 'interfaces' || key === 'missing' || key === 'nascent' || key === 'open' || key === 'excised' || key === 'annotations') {
      return `${key}:\n${childIndent}- `;
    }
    return `${key}:\n${childIndent}`;
  }
  return `${key}: `;
}

function suggestionsFromObjectMeta(
  meta: SchemaObjectMeta,
  analysis: CursorAnalysis,
  skipExisting = true,
): YamlSuggestion[] {
  const entries = Object.entries(meta.properties);
  const out: YamlSuggestion[] = [];
  for (const [key, prop] of entries) {
    if (skipExisting && analysis.siblingKeys.has(key) && key !== analysis.prefix) continue;
    const required = meta.required.has(key);
    out.push({
      label: key,
      insertText: keyInsertText(key, analysis, prop.isCollection),
      kind: 'key',
      detail: required ? 'required' : prop.type ?? (prop.enum ? 'enum' : undefined),
      description: prop.description,
      required,
    });
  }
  return out.sort((a, b) => Number(Boolean(b.required)) - Number(Boolean(a.required)));
}

function actorSuggestions(symbols: DocumentSymbols, filterType?: (type?: string) => boolean): YamlSuggestion[] {
  return symbols.instances
    .filter(inst => !filterType || filterType(inst.type))
    .map(inst => ({
      label: inst.id,
      insertText: inst.id,
      kind: 'actor' as const,
      detail: inst.type ?? 'actor',
      description: inst.label && inst.label !== inst.id ? inst.label : undefined,
    }));
}

function siteSuggestions(symbols: DocumentSymbols): YamlSuggestion[] {
  return symbols.sites.map(site => ({
    label: site.ref,
    insertText: site.ref,
    kind: 'site' as const,
    detail: site.type ? `site · ${site.type}` : 'site',
    description: site.label,
  }));
}

function compartmentSuggestions(symbols: DocumentSymbols, includeStandardsWhenEmpty = false): YamlSuggestion[] {
  if (symbols.compartments.length > 0) {
    return symbols.compartments.map(id => ({
      label: id,
      insertText: id,
      kind: 'compartment' as const,
      detail: 'compartment',
      description: STANDARD_COMPARTMENTS[id]?.label,
    }));
  }
  if (!includeStandardsWhenEmpty) return [];
  return Object.values(STANDARD_COMPARTMENTS).map(comp => ({
    label: comp.id,
    insertText: comp.id,
    kind: 'compartment' as const,
    detail: 'standard compartment',
    description: comp.label,
  }));
}

function referenceSuggestions(symbols: DocumentSymbols): YamlSuggestion[] {
  return symbols.references.map(ref => ({
    label: ref.id,
    insertText: ref.id,
    kind: 'reference' as const,
    detail: 'reference',
    description: ref.citation,
  }));
}

function alignmentSuggestions(symbols: DocumentSymbols): YamlSuggestion[] {
  return symbols.alignments.map(id => ({
    label: id,
    insertText: id,
    kind: 'alignment' as const,
    detail: 'alignment',
  }));
}

function interfaceSuggestions(symbols: DocumentSymbols, actorOrInstanceId: string | undefined): YamlSuggestion[] {
  if (!actorOrInstanceId) return [];
  const baseId = actorOrInstanceId.split('#')[0]!.split('.')[0]!;
  const actor = symbols.actors.find(item => item.id === baseId);
  if (!actor) return [];
  return actor.interfaces.map(id => ({
    label: id,
    insertText: id,
    kind: 'interface' as const,
    detail: `${actor.id} interface`,
  }));
}

function actionFieldSuggestions(
  actionDef: ActionDefinition,
  analysis: CursorAnalysis,
): YamlSuggestion[] {
  const fields: Record<string, FieldSpec> = { ...actionDef.fields, ...BASE_FIELDS };
  const out: YamlSuggestion[] = [];
  if (!analysis.siblingKeys.has('type') || analysis.prefix === 'type') {
    out.push({
      label: 'type',
      insertText: keyInsertText('type', analysis, false),
      kind: 'key',
      detail: 'required',
      description: FALLBACK_DESCRIPTIONS['action.type'],
      required: true,
    });
  }
  for (const [key, spec] of Object.entries(fields)) {
    if (analysis.siblingKeys.has(key) && key !== analysis.prefix) continue;
    out.push({
      label: key,
      insertText: keyInsertText(key, analysis, spec.kind === 'actors' || spec.kind === 'interval'),
      kind: 'key',
      detail: spec.required ? `required · ${spec.kind}` : spec.kind,
      description: spec.description,
      required: Boolean(spec.required),
    });
  }
  return out.sort((a, b) => Number(Boolean(b.required)) - Number(Boolean(a.required)));
}

function actionValueSuggestions(
  key: string,
  actionDef: ActionDefinition | undefined,
  symbols: DocumentSymbols,
  siblingValues: Record<string, string>,
  registry: ActionRegistry,
): YamlSuggestion[] {
  if (key === 'type') {
    return registry.list().map(def => ({
      label: def.type,
      insertText: def.type,
      kind: def.kind === 'alias' ? 'alias' : 'action',
      detail: def.kind,
      description: def.description,
    }));
  }
  if (!actionDef) {
    if (key === 'actor' || key === 'by' || key === 'product') return actorSuggestions(symbols);
    if (key === 'target') return [...siteSuggestions(symbols), ...actorSuggestions(symbols)];
    if (key === 'compartment' || key === 'to') return compartmentSuggestions(symbols, true);
    return [];
  }

  const spec = actionDef.fields[key] ?? BASE_FIELDS[key];
  if (!spec) return [];

  if (key === 'alignment') return alignmentSuggestions(symbols);
  if (key === 'interface') return interfaceSuggestions(symbols, siblingValues.actor);
  if (key === 'targetInterface') return interfaceSuggestions(symbols, siblingValues.target);
  if (key === 'site' && spec.kind === 'string' && siblingValues.actor) {
    const baseId = siblingValues.actor.split('#')[0]!;
    const actor = symbols.actors.find(item => item.id === baseId);
    if (actor?.sites.length) {
      return actor.sites.map(site => ({
        label: site.id,
        insertText: site.id,
        kind: 'site',
        detail: `${actor.id} site`,
        description: site.label,
      }));
    }
  }

  switch (spec.kind) {
    case 'actor':
    case 'actors':
      return actorSuggestions(symbols);
    case 'site':
      return siteSuggestions(symbols);
    case 'reference':
      return [...siteSuggestions(symbols), ...actorSuggestions(symbols)];
    case 'compartment':
      return compartmentSuggestions(symbols, true);
    case 'enum':
      return spec.values.map(val => ({
        label: val,
        insertText: val,
        kind: 'value',
        detail: 'enum',
        description: spec.description,
      }));
    case 'boolean':
      return ['true', 'false'].map(val => ({
        label: val,
        insertText: val,
        kind: 'value',
        detail: 'boolean',
      }));
    default:
      return [];
  }
}

function buildContextHelp(
  semantic: SemanticContext,
  analysis: CursorAnalysis,
  catalog: SchemaCatalog,
  registry: ActionRegistry,
): YamlContextHelp | null {
  const pathText = analysis.path.length ? analysis.path.join('.') : 'root';

  if (semantic.kind === 'action') {
    const actionType = analysis.siblingValues.type;
    const actionDef = actionType ? registry.get(actionType) : undefined;
    if (analysis.mode === 'value' && analysis.key === 'type') {
      return {
        path: `${pathText}.type`,
        title: 'Action type',
        description: 'Choose a registered primitive action or biological alias.',
      };
    }
    if (actionDef) {
      const fields = { ...actionDef.fields, ...BASE_FIELDS };
      const requiredFields = Object.entries(fields).filter(([, spec]) => spec.required).map(([k]) => k);
      if (analysis.mode === 'value' && analysis.key && fields[analysis.key]) {
        const spec = fields[analysis.key]!;
        return {
          path: `${pathText}.${analysis.key}`,
          title: `${actionDef.type}.${analysis.key} (${spec.kind})`,
          description: spec.description ?? actionDef.description,
          requiredFields,
        };
      }
      return {
        path: pathText,
        title: `${actionDef.type} (${actionDef.kind})`,
        description: actionDef.description,
        requiredFields,
      };
    }
    return {
      path: pathText,
      title: 'Action node',
      description: 'Specify `type` for an action, or group actions with `sequence` or `parallel`.',
      requiredFields: ['type'],
    };
  }

  const defMap: Partial<Record<SemanticContext['kind'], { title: string; meta: SchemaObjectMeta }>> = {
    root: { title: 'Mechanism root', meta: catalog.root },
    mechanism: { title: 'mechanism', meta: catalog.defs.mechanism! },
    reference: { title: 'references[]', meta: catalog.defs.reference! },
    compartment: { title: 'compartments[]', meta: catalog.defs.compartment! },
    actor: { title: 'actors[]', meta: catalog.defs.actor! },
    site: { title: 'sites[]', meta: catalog.defs.site! },
    'actor-initial': { title: 'actor.initial', meta: catalog.defs.initial! },
    'actor-initial-nucleic': { title: 'initial.nucleic', meta: catalog.defs.nucleicState! },
    'actor-nucleic': { title: 'actor.nucleic', meta: catalog.defs.nucleic! },
    'actor-interface': { title: 'actor.interfaces[]', meta: catalog.defs.interface! },
    'actor-footprint': { title: 'actor.footprint', meta: catalog.defs.footprint! },
    alignment: { title: 'alignments[]', meta: catalog.defs.alignment! },
    'alignment-side': { title: 'alignment side', meta: catalog.defs.alignmentSide! },
    step: { title: 'steps[]', meta: catalog.defs.step! },
    'step-focus': { title: 'step.focus', meta: catalog.defs.stepFocus! },
    'step-annotation': { title: 'step.annotations[]', meta: catalog.defs.stepAnnotation! },
  };

  const entry = defMap[semantic.kind];
  if (!entry) return null;

  if (analysis.mode === 'value' && analysis.key && entry.meta.properties[analysis.key]) {
    const prop = entry.meta.properties[analysis.key]!;
    return {
      path: `${pathText}.${analysis.key}`,
      title: `${entry.title}.${analysis.key}`,
      description: prop.description,
    };
  }

  return {
    path: pathText,
    title: entry.title,
    description: entry.meta.description,
    requiredFields: [...entry.meta.required],
  };
}

function filterAndRank(suggestions: YamlSuggestion[], prefix: string): YamlSuggestion[] {
  const needle = prefix.trim().toLowerCase();
  if (!needle) return suggestions;
  const starts: YamlSuggestion[] = [];
  const contains: YamlSuggestion[] = [];
  for (const item of suggestions) {
    const lower = item.label.toLowerCase();
    if (lower.startsWith(needle)) starts.push(item);
    else if (lower.includes(needle)) contains.push(item);
  }
  return [...starts, ...contains];
}

/**
 * Compute schema-aware and document-aware YAML suggestions at the given character offset.
 */
export function getYamlCompletions(
  source: string,
  offset: number,
  registry: ActionRegistry = builtinRegistry,
): CompletionResult {
  const analysis = analyzeCursor(source, offset);
  if (analysis.mode === 'none') {
    return { suggestions: [], replaceFrom: offset, replaceTo: offset, autoTrigger: false, context: null };
  }

  const catalog = getSchemaCatalog(registry);
  const symbols = extractDocumentSymbols(source, offset);
  const semantic = classifyPath(analysis.path);
  const context = buildContextHelp(semantic, analysis, catalog, registry);

  let raw: YamlSuggestion[] = [];

  if (analysis.mode === 'value' && analysis.key) {
    switch (semantic.kind) {
      case 'root':
        if (analysis.key === 'schemaVersion') {
          raw = [{ label: '8', insertText: '8', kind: 'value', detail: 'current', description: 'Current schema version.' }];
        } else if (analysis.key === 'compartments' && analysis.inFlow) {
          raw = Object.values(STANDARD_COMPARTMENTS).map(comp => ({
            label: comp.id,
            insertText: comp.id,
            kind: 'compartment',
            detail: 'standard',
            description: comp.label,
          }));
        }
        break;
      case 'mechanism':
        if (analysis.key === 'references') raw = referenceSuggestions(symbols);
        break;
      case 'compartment':
        if (analysis.key === 'kind') {
          raw = COMPARTMENT_KINDS.map(kind => ({ label: kind, insertText: kind, kind: 'value', detail: 'kind' }));
        } else if (analysis.key === 'parent') {
          raw = compartmentSuggestions(symbols, true);
        }
        break;
      case 'actor': {
        const prop = catalog.defs.actor!.properties[analysis.key];
        if (analysis.key === 'compartment') raw = compartmentSuggestions(symbols, true);
        else if (prop?.enum) raw = prop.enum.map(val => ({ label: val, insertText: val, kind: 'value', detail: 'enum' }));
        break;
      }
      case 'site': {
        const prop = catalog.defs.site!.properties[analysis.key];
        if (prop?.enum) raw = prop.enum.map(val => ({ label: val, insertText: val, kind: 'value', detail: 'enum' }));
        break;
      }
      case 'actor-initial': {
        const prop = catalog.defs.initial!.properties[analysis.key];
        if (prop?.enum) raw = prop.enum.map(val => ({ label: val, insertText: val, kind: 'value', detail: 'enum' }));
        else if (prop?.type === 'boolean') raw = ['true', 'false'].map(val => ({ label: val, insertText: val, kind: 'value', detail: 'boolean' }));
        break;
      }
      case 'actor-nucleic': {
        const prop = catalog.defs.nucleic!.properties[analysis.key];
        if (prop?.enum) raw = prop.enum.map(val => ({ label: val, insertText: val, kind: 'value', detail: 'enum' }));
        break;
      }
      case 'actor-footprint': {
        const prop = catalog.defs.footprint!.properties[analysis.key];
        if (prop?.enum) raw = prop.enum.map(val => ({ label: val, insertText: val, kind: 'value', detail: 'enum' }));
        break;
      }
      case 'strand-range':
        if (analysis.key === 'strand') {
          raw = ['top', 'bottom'].map(val => ({ label: val, insertText: val, kind: 'value', detail: 'strand' }));
        }
        break;
      case 'alignment':
        if (analysis.key === 'orientation') {
          raw = ['same', 'opposite'].map(val => ({ label: val, insertText: val, kind: 'value', detail: 'enum' }));
        } else if (analysis.key === 'between') {
          raw = actorSuggestions(symbols, type => type === 'dna' || type === 'rna');
        }
        break;
      case 'alignment-side':
        if (analysis.key === 'acid') {
          raw = actorSuggestions(symbols, type => type === 'dna' || type === 'rna');
        }
        break;
      case 'step':
        if (analysis.key === 'references') raw = referenceSuggestions(symbols);
        break;
      case 'step-focus':
        if (analysis.key === 'actors') raw = actorSuggestions(symbols);
        else if (analysis.key === 'target') raw = [...siteSuggestions(symbols), ...actorSuggestions(symbols)];
        break;
      case 'step-annotation':
        if (analysis.key === 'target') raw = [...siteSuggestions(symbols), ...actorSuggestions(symbols)];
        else if (analysis.key === 'emphasis') {
          raw = ['note', 'alert'].map(val => ({ label: val, insertText: val, kind: 'value', detail: 'enum' }));
        }
        break;
      case 'action': {
        const actionDef = analysis.siblingValues.type ? registry.get(analysis.siblingValues.type) : undefined;
        raw = actionValueSuggestions(analysis.key, actionDef, symbols, analysis.siblingValues, registry);
        break;
      }
      default:
        break;
    }
  } else if (semantic.kind === 'scalar-list') {
    if (semantic.ownerKey === 'references') raw = referenceSuggestions(symbols);
    else if (semantic.ownerKey === 'between') raw = actorSuggestions(symbols, type => type === 'dna' || type === 'rna');
    else if (semantic.parent.kind === 'step-focus' && semantic.ownerKey === 'actors') raw = actorSuggestions(symbols);
    else if (semantic.parent.kind === 'action') {
      if (semantic.ownerKey === 'actors') raw = actorSuggestions(symbols);
    }
  } else {
    switch (semantic.kind) {
      case 'root': {
        const existingRoot = new Set([...analysis.siblingKeys, ...symbols.rootKeys]);
        raw = suggestionsFromObjectMeta(catalog.root, { ...analysis, siblingKeys: existingRoot });
        break;
      }
      case 'mechanism':
        raw = suggestionsFromObjectMeta(catalog.defs.mechanism!, analysis);
        break;
      case 'reference':
        raw = suggestionsFromObjectMeta(catalog.defs.reference!, analysis);
        break;
      case 'compartment':
        if (analysis.mode === 'seq-item') {
          const standards = Object.values(STANDARD_COMPARTMENTS)
            .filter(comp => !symbols.compartments.includes(comp.id))
            .map(comp => ({
              label: comp.id,
              insertText: comp.id,
              kind: 'compartment' as const,
              detail: 'standard',
              description: comp.label,
            }));
          raw = [...standards, ...suggestionsFromObjectMeta(catalog.defs.compartment!, analysis)];
        } else {
          raw = suggestionsFromObjectMeta(catalog.defs.compartment!, analysis);
        }
        break;
      case 'actor':
        raw = suggestionsFromObjectMeta(catalog.defs.actor!, analysis);
        break;
      case 'site':
        raw = suggestionsFromObjectMeta(catalog.defs.site!, analysis);
        break;
      case 'actor-initial':
        raw = suggestionsFromObjectMeta(catalog.defs.initial!, analysis);
        break;
      case 'actor-initial-nucleic':
        raw = suggestionsFromObjectMeta(catalog.defs.nucleicState!, analysis);
        break;
      case 'strand-range':
        raw = suggestionsFromObjectMeta(catalog.defs.strandRange!, analysis);
        break;
      case 'interval':
        raw = suggestionsFromObjectMeta(catalog.defs.interval!, analysis);
        break;
      case 'actor-nucleic':
        raw = suggestionsFromObjectMeta(catalog.defs.nucleic!, analysis);
        break;
      case 'actor-nucleic-strands':
        raw = suggestionsFromObjectMeta(catalog.defs.nucleicStrands!, analysis);
        break;
      case 'actor-nucleic-strand':
        raw = suggestionsFromObjectMeta(catalog.defs.nucleicStrand!, analysis);
        break;
      case 'actor-interface':
        raw = suggestionsFromObjectMeta(catalog.defs.interface!, analysis);
        break;
      case 'actor-footprint':
        raw = suggestionsFromObjectMeta(catalog.defs.footprint!, analysis);
        break;
      case 'point':
        raw = suggestionsFromObjectMeta(catalog.defs.point!, analysis);
        break;
      case 'alignment':
        raw = suggestionsFromObjectMeta(catalog.defs.alignment!, analysis);
        break;
      case 'alignment-side':
        raw = suggestionsFromObjectMeta(catalog.defs.alignmentSide!, analysis);
        break;
      case 'step':
        raw = suggestionsFromObjectMeta(catalog.defs.step!, analysis);
        break;
      case 'step-focus':
        raw = suggestionsFromObjectMeta(catalog.defs.stepFocus!, analysis);
        break;
      case 'step-annotation':
        raw = suggestionsFromObjectMeta(catalog.defs.stepAnnotation!, analysis);
        break;
      case 'action': {
        const actionType = analysis.siblingValues.type;
        const actionDef = actionType ? registry.get(actionType) : undefined;
        if (actionDef) {
          raw = actionFieldSuggestions(actionDef, analysis);
        } else {
          raw = [
            {
              label: 'type',
              insertText: keyInsertText('type', analysis, false),
              kind: 'key',
              detail: 'required',
              description: FALLBACK_DESCRIPTIONS['action.type'],
              required: true,
            },
            {
              label: 'sequence',
              insertText: keyInsertText('sequence', analysis, true),
              kind: 'key',
              detail: 'group',
              description: FALLBACK_DESCRIPTIONS['action.sequence'],
            },
            {
              label: 'parallel',
              insertText: keyInsertText('parallel', analysis, true),
              kind: 'key',
              detail: 'group',
              description: FALLBACK_DESCRIPTIONS['action.parallel'],
            },
          ];
        }
        break;
      }
      default:
        break;
    }
  }

  const suggestions = filterAndRank(raw, analysis.prefix);
  const autoTrigger = analysis.autoTrigger && suggestions.length > 0 && !(suggestions.length === 1 && suggestions[0]!.label === analysis.prefix);

  return {
    suggestions,
    replaceFrom: analysis.replaceFrom,
    replaceTo: analysis.replaceTo,
    autoTrigger,
    context,
  };
}

/**
 * Apply a chosen suggestion to the YAML text and return the updated string + next caret offset.
 */
export function applyYamlSuggestion(
  source: string,
  completion: Pick<CompletionResult, 'replaceFrom' | 'replaceTo'>,
  suggestion: YamlSuggestion,
): { value: string; caret: number } {
  const before = source.slice(0, completion.replaceFrom);
  const after = source.slice(completion.replaceTo);
  const value = `${before}${suggestion.insertText}${after}`;
  return { value, caret: before.length + suggestion.insertText.length };
}
