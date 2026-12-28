import {
  BASE_FIELDS,
  COMPARTMENT_KINDS,
  MechanismValidationError,
  STANDARD_COMPARTMENTS,
  builtinRegistry,
  compileMechanism,
  instanceIds,
  toJsonSchema,
  validateMechanism,
  type ActionDefinition,
  type ActionRegistry,
  type FieldSpec,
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
  type YAMLMap,
} from 'yaml';

export type SuggestionKind =
  | 'key'
  | 'action'
  | 'alias'
  | 'actor'
  | 'site'
  | 'compartment'
  | 'alignment'
  | 'reference'
  | 'interface'
  | 'value';

export interface YamlSuggestion {
  label: string;
  insertText: string;
  kind: SuggestionKind;
  detail?: string;
  description?: string;
  required?: boolean;
}

export interface YamlContextHelp {
  path: string;
  title: string;
  description?: string;
  requiredFields?: string[];
}

export interface CompletionResult {
  suggestions: YamlSuggestion[];
  replaceFrom: number;
  replaceTo: number;
  autoTrigger: boolean;
  context: YamlContextHelp | null;
}

export interface YamlDiagnostic {
  message: string;
  line: number;
  column: number;
  startOffset: number;
  endOffset: number;
  path?: string;
  source: 'yaml' | 'validation' | 'compile';
}

export interface ActorSymbol {
  id: string;
  type?: string;
  label?: string;
  copies?: number;
  sites: { id: string; label?: string; type?: string }[];
  interfaces: string[];
}

export interface DocumentSymbols {
  compartments: string[];
  actors: ActorSymbol[];
  instances: { id: string; actorId: string; type?: string; label?: string }[];
  sites: { ref: string; actorId: string; siteId: string; label?: string; type?: string }[];
  alignments: string[];
  references: { id: string; citation?: string }[];
  rootKeys: string[];
}

export interface YamlAnalysis {
  definition: MechanismDefinition | null;
  diagnostics: YamlDiagnostic[];
  errorText: string | null;
  symbols: DocumentSymbols;
}

export interface CursorPosition {
  line: number;
  column: number;
}

// ---- Schema metadata derived directly from @molecular-motion/core ----

interface SchemaObjectMeta {
  properties: Record<string, SchemaPropMeta>;
  required: Set<string>;
  description?: string;
}

interface SchemaPropMeta {
  description?: string;
  enum?: string[];
  type?: string;
  const?: unknown;
  isCollection?: boolean;
  isObject?: boolean;
}

interface JsonSchemaNode {
  type?: string;
  description?: string;
  enum?: unknown[];
  const?: unknown;
  required?: string[];
  properties?: Record<string, JsonSchemaNode>;
  $ref?: string;
  oneOf?: JsonSchemaNode[];
  items?: JsonSchemaNode;
  prefixItems?: JsonSchemaNode[];
}

interface SchemaCatalog {
  root: SchemaObjectMeta;
  defs: Record<string, SchemaObjectMeta>;
}

const FALLBACK_DESCRIPTIONS: Record<string, string> = {
  schemaVersion: 'Mechanism schema version (7).',
  mechanism: 'Mechanism metadata: id, name, description and references.',
  compartments: 'Cellular compartments where actors reside or translocate.',
  actors: 'Molecules, proteins, complexes, DNA and RNA participating in the mechanism.',
  alignments: 'Homologous nucleic-acid ranges whose strands may pair.',
  steps: 'Ordered sequence of biological steps and their actions.',
  references: 'Scientific citations referenced by the mechanism or steps.',
  'mechanism.id': 'Unique lowercase hyphenated identifier matching the filename.',
  'mechanism.name': 'Human-readable mechanism title.',
  'mechanism.description': 'Overview of the biological mechanism.',
  'mechanism.references': 'List of reference IDs defined in top-level references.',
  'actor.id': 'Unique lowercase actor identifier (e.g. dna, parp1).',
  'actor.type': 'Molecular class of the actor.',
  'actor.label': 'Display label shown in the figure.',
  'actor.description': 'Short biological summary of the actor.',
  'actor.color': 'CSS colour for the actor (e.g. "#8b78d0").',
  'actor.compartment': 'Initial compartment ID declared in compartments.',
  'actor.sites': 'Named sites on this actor (coordinates on DNA/RNA).',
  'actor.initial': 'Initial presence, visibility, activity or strand state.',
  'actor.position': 'Optional manual layout override { x, y }.',
  'site.id': 'Unique site identifier within this actor.',
  'site.type': 'Optional biological site type (e.g. guanine, promoter).',
  'site.label': 'Display label for the site.',
  'step.id': 'Unique lowercase step identifier.',
  'step.title': 'Short heading shown for this step.',
  'step.summary': 'One-line explanation shown beneath the step heading.',
  'step.description': 'Detailed biological narrative for the step.',
  'step.keyEvents': 'Bullet list of notable molecular events in this step.',
  'step.references': 'Reference IDs supporting this step.',
  'step.duration': 'Step duration override in milliseconds.',
  'step.actions': 'Actions (or sequence/parallel groups) executed in this step.',
  'action.type': 'Registered biological action or alias.',
  'action.sequence': 'Run child actions sequentially one after another.',
  'action.parallel': 'Run child actions concurrently within the same step.',
};

const BLOCK_COLLECTION_KEYS = new Set([
  'mechanism',
  'actors',
  'sites',
  'steps',
  'actions',
  'sequence',
  'parallel',
  'alignments',
  'interfaces',
  'initial',
  'nucleic',
  'footprint',
  'strands',
  'position',
  'a',
  'b',
  'missing',
  'nascent',
  'open',
  'excised',
]);

const INLINE_ARRAY_KEYS = new Set([
  'compartments',
  'references',
  'keyEvents',
  'span',
  'range',
  'between',
]);

let cachedCatalog: SchemaCatalog | null = null;

function readSchemaObject(node: JsonSchemaNode | undefined, defs: Record<string, JsonSchemaNode>, prefix: string): SchemaObjectMeta {
  const properties: Record<string, SchemaPropMeta> = {};
  const required = new Set(node?.required ?? []);
  for (const [key, raw] of Object.entries(node?.properties ?? {})) {
    const resolved = raw.$ref ? resolveRef(raw.$ref, defs) : raw;
    const isArray = resolved?.type === 'array' || Boolean(resolved?.items) || Boolean(resolved?.prefixItems);
    const isObject = resolved?.type === 'object' || Boolean(resolved?.properties);
    properties[key] = {
      description: raw.description ?? resolved?.description ?? FALLBACK_DESCRIPTIONS[prefix ? `${prefix}.${key}` : key],
      enum: Array.isArray(resolved?.enum) ? resolved.enum.map(String) : undefined,
      type: resolved?.type,
      const: resolved?.const,
      isCollection: isArray || isObject,
      isObject,
    };
  }
  return { properties, required, description: node?.description };
}

function resolveRef(ref: string, defs: Record<string, JsonSchemaNode>): JsonSchemaNode | undefined {
  const match = /^#\/\$defs\/(.+)$/.exec(ref);
  return match ? defs[match[1]!] : undefined;
}

function getSchemaCatalog(registry: ActionRegistry = builtinRegistry): SchemaCatalog {
  if (registry === builtinRegistry && cachedCatalog) return cachedCatalog;
  const schema = toJsonSchema(registry) as JsonSchemaNode & { $defs?: Record<string, JsonSchemaNode> };
  const rawDefs = schema.$defs ?? {};
  const compartmentObj = rawDefs.compartment?.oneOf?.find(branch => branch.type === 'object');
  const actorInterface = rawDefs.actor?.properties?.interfaces?.items;
  const actorFootprint = rawDefs.actor?.properties?.footprint;
  const actorInitial = rawDefs.actor?.properties?.initial;
  const nucleicStrands = rawDefs.nucleic?.properties?.strands;

  const catalog: SchemaCatalog = {
    root: readSchemaObject(schema, rawDefs, ''),
    defs: {
      mechanism: readSchemaObject(schema.properties?.mechanism, rawDefs, 'mechanism'),
      reference: readSchemaObject(rawDefs.reference, rawDefs, 'reference'),
      compartment: readSchemaObject(compartmentObj, rawDefs, 'compartment'),
      actor: readSchemaObject(rawDefs.actor, rawDefs, 'actor'),
      site: readSchemaObject(rawDefs.site, rawDefs, 'site'),
      nucleic: readSchemaObject(rawDefs.nucleic, rawDefs, 'nucleic'),
      nucleicStrands: readSchemaObject(nucleicStrands, rawDefs, 'nucleic.strands'),
      nucleicStrand: { properties: { label: { type: 'string', description: 'Optional display label for this strand.' } }, required: new Set() },
      nucleicState: readSchemaObject(rawDefs.nucleicState, rawDefs, 'nucleicState'),
      interval: readSchemaObject(rawDefs.interval, rawDefs, 'interval'),
      strandRange: readSchemaObject(rawDefs.strandRange, rawDefs, 'strandRange'),
      alignment: readSchemaObject(rawDefs.alignment, rawDefs, 'alignment'),
      alignmentSide: readSchemaObject(rawDefs.alignmentSide, rawDefs, 'alignmentSide'),
      point: readSchemaObject(rawDefs.point, rawDefs, 'point'),
      interface: readSchemaObject(actorInterface, rawDefs, 'interface'),
      footprint: readSchemaObject(actorFootprint, rawDefs, 'footprint'),
      initial: readSchemaObject(actorInitial, rawDefs, 'initial'),
      step: readSchemaObject(rawDefs.step, rawDefs, 'step'),
    },
  };
  if (registry === builtinRegistry) cachedCatalog = catalog;
  return catalog;
}

// ---- Cursor utilities ----

export function cursorPositionAt(source: string, offset: number): CursorPosition {
  const clamped = Math.max(0, Math.min(offset, source.length));
  let line = 1;
  let lastBreak = -1;
  for (let i = 0; i < clamped; i++) {
    if (source.charCodeAt(i) === 10) {
      line += 1;
      lastBreak = i;
    }
  }
  return { line, column: clamped - lastBreak };
}

export function lineOffsets(source: string, line: number): { start: number; end: number } {
  const target = Math.max(1, line);
  let current = 1;
  let start = 0;
  for (let i = 0; i < source.length; i++) {
    if (current === target) {
      const nextNewline = source.indexOf('\n', i);
      return { start, end: nextNewline === -1 ? source.length : nextNewline };
    }
    if (source.charCodeAt(i) === 10) {
      current += 1;
      start = i + 1;
    }
  }
  return { start: source.length, end: source.length };
}

// ---- AST Symbol Extraction ----

function scalarText(node: unknown): string | undefined {
  if (!isScalar(node)) return undefined;
  if (typeof node.value === 'string') return node.value;
  if (typeof node.value === 'number' || typeof node.value === 'boolean') return String(node.value);
  return undefined;
}

function mapField(map: YAMLMap, key: string): unknown {
  for (const pair of map.items) {
    if (isPair(pair) && scalarText(pair.key) === key) return pair.value;
  }
  return undefined;
}

function extractSymbolsFromDoc(doc: Document.Parsed): DocumentSymbols {
  const compartments: string[] = [];
  const actors: ActorSymbol[] = [];
  const instances: DocumentSymbols['instances'] = [];
  const sites: DocumentSymbols['sites'] = [];
  const alignments: string[] = [];
  const references: DocumentSymbols['references'] = [];
  const rootKeys: string[] = [];

  if (!isMap(doc.contents)) {
    return { compartments, actors, instances, sites, alignments, references, rootKeys };
  }

  for (const pair of doc.contents.items) {
    if (!isPair(pair)) continue;
    const key = scalarText(pair.key);
    if (key) rootKeys.push(key);
  }

  const rawCompartments = mapField(doc.contents, 'compartments');
  if (isSeq(rawCompartments)) {
    const seen = new Set<string>();
    for (const item of rawCompartments.items) {
      const id = isMap(item) ? scalarText(mapField(item, 'id')) : scalarText(item);
      if (id && !seen.has(id)) {
        seen.add(id);
        compartments.push(id);
      }
    }
  }

  const rawActors = mapField(doc.contents, 'actors');
  if (isSeq(rawActors)) {
    const seenActors = new Set<string>();
    for (const item of rawActors.items) {
      if (!isMap(item)) continue;
      const id = scalarText(mapField(item, 'id'));
      if (!id || seenActors.has(id)) continue;
      seenActors.add(id);
      const type = scalarText(mapField(item, 'type'));
      const label = scalarText(mapField(item, 'label'));
      const copiesNode = mapField(item, 'copies');
      const copies = isScalar(copiesNode) && typeof copiesNode.value === 'number' && Number.isInteger(copiesNode.value) && copiesNode.value >= 2
        ? copiesNode.value
        : undefined;

      const actorSites: ActorSymbol['sites'] = [];
      const rawSites = mapField(item, 'sites');
      if (isSeq(rawSites)) {
        for (const siteItem of rawSites.items) {
          if (!isMap(siteItem)) continue;
          const siteId = scalarText(mapField(siteItem, 'id'));
          if (!siteId) continue;
          actorSites.push({
            id: siteId,
            label: scalarText(mapField(siteItem, 'label')),
            type: scalarText(mapField(siteItem, 'type')),
          });
        }
      }

      const actorInterfaces: string[] = [];
      const rawInterfaces = mapField(item, 'interfaces');
      if (isSeq(rawInterfaces)) {
        for (const ifaceItem of rawInterfaces.items) {
          if (!isMap(ifaceItem)) continue;
          const ifaceId = scalarText(mapField(ifaceItem, 'id'));
          if (ifaceId) actorInterfaces.push(ifaceId);
        }
      }

      actors.push({ id, type, label, copies, sites: actorSites, interfaces: actorInterfaces });
      for (const instanceId of instanceIds({ id, copies })) {
        instances.push({ id: instanceId, actorId: id, type, label });
        for (const site of actorSites) {
          sites.push({ ref: `${instanceId}.${site.id}`, actorId: instanceId, siteId: site.id, label: site.label, type: site.type });
        }
      }
    }
  }

  const rawAlignments = mapField(doc.contents, 'alignments');
  if (isSeq(rawAlignments)) {
    for (const item of rawAlignments.items) {
      if (!isMap(item)) continue;
      const id = scalarText(mapField(item, 'id'));
      if (id) alignments.push(id);
    }
  }

  const rawReferences = mapField(doc.contents, 'references');
  if (isSeq(rawReferences)) {
    for (const item of rawReferences.items) {
      if (!isMap(item)) continue;
      const id = scalarText(mapField(item, 'id'));
      if (id) references.push({ id, citation: scalarText(mapField(item, 'citation')) });
    }
  }

  return { compartments, actors, instances, sites, alignments, references, rootKeys };
}

export function extractDocumentSymbols(source: string, cursorOffset?: number): DocumentSymbols {
  const doc = parseDocument(source, { strict: false });
  const primary = extractSymbolsFromDoc(doc);
  if (doc.errors.length === 0 || cursorOffset === undefined) return primary;

  // When the user is mid-line, blanking out only the cursor line lets the parser recover surrounding declarations.
  const { line } = cursorPositionAt(source, cursorOffset);
  const { start, end } = lineOffsets(source, line);
  const sanitized = `${source.slice(0, start)}${' '.repeat(end - start)}${source.slice(end)}`;
  const recovered = extractSymbolsFromDoc(parseDocument(sanitized, { strict: false }));
  return {
    compartments: recovered.compartments.length >= primary.compartments.length ? recovered.compartments : primary.compartments,
    actors: recovered.actors.length >= primary.actors.length ? recovered.actors : primary.actors,
    instances: recovered.instances.length >= primary.instances.length ? recovered.instances : primary.instances,
    sites: recovered.sites.length >= primary.sites.length ? recovered.sites : primary.sites,
    alignments: recovered.alignments.length >= primary.alignments.length ? recovered.alignments : primary.alignments,
    references: recovered.references.length >= primary.references.length ? recovered.references : primary.references,
    rootKeys: recovered.rootKeys.length >= primary.rootKeys.length ? recovered.rootKeys : primary.rootKeys,
  };
}

// ---- Diagnostics with AST line/column mapping ----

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

function firstLineEnd(source: string, offset: number): number {
  const newline = source.indexOf('\n', offset);
  return newline === -1 ? source.length : newline;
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

// ---- Context-Aware YAML Completion Engine ----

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
      // Pop frames deeper than the sequence dash; also pop a previous sibling seq item at the same dash indent.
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

  // Pop frames that are deeper than the cursor line's indentation.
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

  // Clone sibling keys/values and also scan forward in the same map item so keys below cursor are visible too.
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

  // Check if cursor is inside an unclosed flow structure ({...} or [...]) on the current line.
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
    // Only auto-trigger after `: ` (at least one space after colon) so typing `id:` doesn't flash immediately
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

  // If the full line has a colon later and cursor is before the colon, we are editing a key name.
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
  if (isActionPath(path)) return { kind: 'action' };
  // Block sequence under an action field, e.g. `steps.[].actions.[].actors.[]` (for `coat`)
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
    if (key === 'actors' || key === 'sites' || key === 'steps' || key === 'actions' || key === 'sequence' || key === 'parallel' || key === 'alignments' || key === 'interfaces' || key === 'missing' || key === 'nascent' || key === 'open' || key === 'excised') {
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
    // Fallback when `type:` is not yet filled in
    if (key === 'actor' || key === 'by' || key === 'product') return actorSuggestions(symbols);
    if (key === 'target') return [...siteSuggestions(symbols), ...actorSuggestions(symbols)];
    if (key === 'compartment' || key === 'to') return compartmentSuggestions(symbols, true);
    return [];
  }

  const spec = actionDef.fields[key] ?? BASE_FIELDS[key];
  if (!spec) return [];

  // Contextual refinements for known string fields (alignment, interface, targetInterface, site)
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
          raw = [{ label: '7', insertText: '7', kind: 'value', detail: 'current', description: 'Current schema version.' }];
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
    else if (semantic.parent.kind === 'action') {
      // e.g. block list under `actors:` of `coat`
      if (semantic.ownerKey === 'actors') raw = actorSuggestions(symbols);
    }
  } else {
    // Key or sequence-item mode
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
