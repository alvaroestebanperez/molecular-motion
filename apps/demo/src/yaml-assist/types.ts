import type { MechanismDefinition } from '@molecular-motion/core';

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
