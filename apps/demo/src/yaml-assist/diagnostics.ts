import {
  MechanismValidationError,
  builtinRegistry,
  compileMechanism,
  validateMechanism,
  type ActionRegistry,
  type MechanismDefinition,
} from '@molecular-motion/core';
import {
  LineCounter,
  isMap,
  isNode,
  isPair,
  isScalar,
  isSeq,
  parseDocument,
  type Document,
  type Node,
} from 'yaml';
import { cursorPositionAt, firstLineEnd } from './cursor';
import { extractSymbolsFromDoc, mapField, scalarText } from './symbols';
import type { CursorPosition, YamlAnalysis, YamlDiagnostic } from './types';

type PathSegment = string | number;

function parsePathSegments(rawPath: string): PathSegment[] {
  const segments: PathSegment[] = [];
  const tokenPattern = /([a-zA-Z_][a-zA-Z0-9_-]*)|\[(\d+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = tokenPattern.exec(rawPath)) !== null) {
    if (match[1] !== undefined) segments.push(match[1]);
    else if (match[2] !== undefined) segments.push(Number(match[2]));
  }
  return segments;
}

function extractIssuePath(issue: string): { path?: string; segments: PathSegment[]; fallbackCompartmentId?: string } {
  const compartmentNamed = /^compartment "([^"]+)"/.exec(issue);
  if (compartmentNamed) {
    return { path: 'compartments', segments: ['compartments'], fallbackCompartmentId: compartmentNamed[1] };
  }
  const compartmentDup = /^compartments duplicates "([^"]+)"/.exec(issue);
  if (compartmentDup) {
    return { path: 'compartments', segments: ['compartments'], fallbackCompartmentId: compartmentDup[1] };
  }
  const match = /^([a-zA-Z_][a-zA-Z0-9_-]*(?:\[\d+\]|\.[a-zA-Z_][a-zA-Z0-9_-]*)*)(?:\s+\(expanded from "[^"]+"\)(?:\.([a-zA-Z_][a-zA-Z0-9_-]*(?:\[\d+\]|\.[a-zA-Z_][a-zA-Z0-9_-]*)*))?)?(?=[\s:]|$)/.exec(issue);
  if (!match) return { segments: [] };
  const basePath = match[1]!;
  if (basePath === 'root') return { path: 'root', segments: [] };
  const expandedField = match[2];
  const fullPath = expandedField ? `${basePath}.${expandedField}` : basePath;
  return { path: fullPath, segments: parsePathSegments(fullPath) };
}

function rangeForPair(pair: { key: unknown; value: unknown }, source: string): [number, number] | null {
  const valueNode = isNode(pair.value) ? pair.value : null;
  const keyNode = isNode(pair.key) ? pair.key : null;
  if (valueNode && isScalar(valueNode) && valueNode.range && valueNode.range[1] > valueNode.range[0]) {
    return [valueNode.range[0], valueNode.range[1]];
  }
  if (keyNode?.range) {
    return [keyNode.range[0], Math.min(keyNode.range[1], firstLineEnd(source, keyNode.range[0]))];
  }
  if (valueNode?.range) {
    return [valueNode.range[0], firstLineEnd(source, valueNode.range[0])];
  }
  return null;
}

function locateSegmentsInAst(
  doc: Document.Parsed,
  source: string,
  segments: PathSegment[],
  fallbackCompartmentId?: string,
): [number, number] {
  if (!isNode(doc.contents)) return [0, Math.min(source.length, firstLineEnd(source, 0))];

  if (fallbackCompartmentId && isMap(doc.contents)) {
    const rawCompartments = mapField(doc.contents, 'compartments');
    if (isSeq(rawCompartments)) {
      let found: Node | null = null;
      for (const item of rawCompartments.items) {
        const id = isMap(item) ? scalarText(mapField(item, 'id')) : scalarText(item);
        if (id === fallbackCompartmentId && isNode(item)) {
          found = item;
        }
      }
      if (found?.range) return [found.range[0], Math.min(found.range[1], firstLineEnd(source, found.range[0]))];
    }
  }

  let current: unknown = doc.contents;
  let lastNode: Node | null = doc.contents;
  let lastPair: { key: unknown; value: unknown } | null = null;
  let matchedAll = true;

  for (const seg of segments) {
    if (typeof seg === 'string' && isMap(current)) {
      const pair = current.items.find(item => isPair(item) && scalarText(item.key) === seg);
      if (!pair) {
        matchedAll = false;
        break;
      }
      lastPair = pair;
      if (isNode(pair.value)) {
        lastNode = pair.value;
        current = pair.value;
      } else {
        if (isNode(pair.key)) lastNode = pair.key;
        current = null;
      }
    } else if (typeof seg === 'number' && isSeq(current)) {
      const item = current.items[seg];
      if (!isNode(item)) {
        matchedAll = false;
        break;
      }
      lastPair = null;
      lastNode = item;
      current = item;
    } else {
      matchedAll = false;
      break;
    }
  }

  if (matchedAll && lastPair) {
    const pairRange = rangeForPair(lastPair, source);
    if (pairRange) return pairRange;
  }

  if (lastNode?.range) {
    const start = Math.max(0, Math.min(lastNode.range[0], source.length));
    const end = Math.max(start, Math.min(lastNode.range[1], firstLineEnd(source, start)));
    return [start, end];
  }

  return [0, Math.min(source.length, firstLineEnd(source, 0))];
}

function cleanYamlErrorMessage(rawMessage: string): string {
  const firstLine = rawMessage.split('\n')[0]?.trim() ?? rawMessage.trim();
  return firstLine.replace(/\s+at line \d+, column \d+:?$/, '');
}

function offsetToLineCol(lineCounter: LineCounter, source: string, offset: number): CursorPosition {
  const clamped = Math.max(0, Math.min(offset, source.length));
  try {
    const pos = lineCounter.linePos(clamped);
    if (pos) return { line: pos.line, column: pos.col };
  } catch {
    // fall through to manual calculation
  }
  return cursorPositionAt(source, clamped);
}

/**
 * Parse, validate, and compile YAML source, returning either the compiled definition
 * or structured diagnostics with exact 1-based line/column positions mapped through the YAML AST.
 */
export function analyzeYaml(source: string, registry: ActionRegistry = builtinRegistry): YamlAnalysis {
  const lineCounter = new LineCounter();
  const doc = parseDocument(source, { lineCounter });
  const symbols = extractSymbolsFromDoc(doc);

  if (doc.errors.length > 0) {
    const diagnostics: YamlDiagnostic[] = doc.errors.map(err => {
      const startOffset = Math.max(0, Math.min(err.pos?.[0] ?? 0, source.length));
      const endOffset = Math.max(startOffset, Math.min(err.pos?.[1] ?? firstLineEnd(source, startOffset), source.length));
      const linePos = err.linePos?.[0]
        ? { line: err.linePos[0].line, column: err.linePos[0].col }
        : offsetToLineCol(lineCounter, source, startOffset);
      return {
        message: cleanYamlErrorMessage(err.message),
        line: linePos.line,
        column: linePos.column,
        startOffset,
        endOffset: endOffset > startOffset ? endOffset : firstLineEnd(source, startOffset),
        source: 'yaml',
      };
    });
    return {
      definition: null,
      diagnostics,
      errorText: diagnostics.map(d => `Line ${d.line}: ${d.message}`).join('\n'),
      symbols,
    };
  }

  let parsedValue: unknown;
  try {
    parsedValue = doc.toJS();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      definition: null,
      diagnostics: [{ message, line: 1, column: 1, startOffset: 0, endOffset: firstLineEnd(source, 0), source: 'yaml' }],
      errorText: message,
      symbols,
    };
  }

  const mapIssues = (issues: string[], sourceKind: 'validation' | 'compile'): YamlDiagnostic[] =>
    issues.map(issue => {
      const { path, segments, fallbackCompartmentId } = extractIssuePath(issue);
      const [startOffset, endOffset] = locateSegmentsInAst(doc, source, segments, fallbackCompartmentId);
      const { line, column } = offsetToLineCol(lineCounter, source, startOffset);
      return {
        message: issue,
        line,
        column,
        startOffset,
        endOffset,
        ...(path && { path }),
        source: sourceKind,
      };
    });

  let definition: MechanismDefinition;
  try {
    definition = validateMechanism(parsedValue, { registry });
  } catch (error) {
    if (error instanceof MechanismValidationError) {
      const diagnostics = mapIssues(error.issues, 'validation');
      return { definition: null, diagnostics, errorText: error.issues.join('\n'), symbols };
    }
    const message = error instanceof Error ? error.message : String(error);
    return {
      definition: null,
      diagnostics: [{ message, line: 1, column: 1, startOffset: 0, endOffset: firstLineEnd(source, 0), source: 'validation' }],
      errorText: message,
      symbols,
    };
  }

  try {
    compileMechanism(definition, { registry });
    return { definition, diagnostics: [], errorText: null, symbols };
  } catch (error) {
    if (error instanceof MechanismValidationError) {
      const diagnostics = mapIssues(error.issues, 'compile');
      return { definition: null, diagnostics, errorText: error.issues.join('\n'), symbols };
    }
    const message = error instanceof Error ? error.message : String(error);
    return {
      definition: null,
      diagnostics: [{ message, line: 1, column: 1, startOffset: 0, endOffset: firstLineEnd(source, 0), source: 'compile' }],
      errorText: message,
      symbols,
    };
  }
}
