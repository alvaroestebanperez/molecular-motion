import { instanceIds } from '@molecular-motion/core';
import { isMap, isPair, isScalar, isSeq, parseDocument, type Document, type YAMLMap } from 'yaml';
import { cursorPositionAt, lineOffsets } from './cursor';
import type { ActorSymbol, DocumentSymbols } from './types';

export function scalarText(node: unknown): string | undefined {
  if (!isScalar(node)) return undefined;
  if (typeof node.value === 'string') return node.value;
  if (typeof node.value === 'number' || typeof node.value === 'boolean') return String(node.value);
  return undefined;
}

export function mapField(map: YAMLMap, key: string): unknown {
  for (const pair of map.items) {
    if (isPair(pair) && scalarText(pair.key) === key) return pair.value;
  }
  return undefined;
}

export function extractSymbolsFromDoc(doc: Document.Parsed): DocumentSymbols {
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
