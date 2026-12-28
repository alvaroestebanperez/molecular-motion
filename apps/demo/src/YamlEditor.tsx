import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { GuidedBuilder } from './GuidedBuilder';
import type { GuidedInsertResult } from './guided-yaml';
import {
  applyYamlSuggestion,
  cursorPositionAt,
  getYamlCompletions,
  lineOffsets,
  type YamlDiagnostic,
  type YamlSuggestion,
} from './yaml-assist';

interface YamlEditorProps {
  source: string;
  onChange(next: string): void;
  hasError: boolean;
  cursorOffset: number;
  onCursorChange(offset: number): void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
}

/**
 * Lightweight, schema-aware YAML editor built directly on a native <textarea>.
 * Supports Ctrl+Space / Alt+Space and prefix-triggered autocomplete, Tab indentation
 * with Escape-to-leave keyboard accessibility, and live contextual schema help.
 */
export function YamlEditor({
  source,
  onChange,
  hasError,
  cursorOffset,
  onCursorChange,
  textareaRef,
}: YamlEditorProps) {
  const editorId = useId();
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [tabMovesFocus, setTabMovesFocus] = useState(false);
  const pendingSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const cursor = useMemo(() => cursorPositionAt(source, cursorOffset), [source, cursorOffset]);
  const completion = useMemo(() => getYamlCompletions(source, cursorOffset), [source, cursorOffset]);
  const suggestions = completion.suggestions;
  const showSuggestions = open && suggestions.length > 0;
  const clampedActive = suggestions.length > 0 ? Math.min(activeIndex, suggestions.length - 1) : 0;
  const activeOptionId = showSuggestions ? `${listboxId}-opt-${clampedActive}` : undefined;

  useLayoutEffect(() => {
    const pending = pendingSelectionRef.current;
    const textarea = textareaRef.current;
    if (!pending || !textarea) return;
    pendingSelectionRef.current = null;
    textarea.setSelectionRange(pending.start, pending.end);
  }, [source, textareaRef]);

  useEffect(() => {
    if (!showSuggestions || !listRef.current) return;
    const activeEl = listRef.current.children[clampedActive] as HTMLElement | undefined;
    activeEl?.scrollIntoView?.({ block: 'nearest' });
  }, [showSuggestions, clampedActive]);

  const applySuggestion = (suggestion: YamlSuggestion) => {
    const applied = applyYamlSuggestion(source, completion, suggestion);
    pendingSelectionRef.current = { start: applied.caret, end: applied.caret };
    onChange(applied.value);
    onCursorChange(applied.caret);
    setActiveIndex(0);
    setTabMovesFocus(false);
    // Keep popup open if inserting a key immediately places cursor in a value position with options (e.g. `type: `)
    const followUp = getYamlCompletions(applied.value, applied.caret);
    setOpen(followUp.autoTrigger && suggestion.kind === 'key');
    textareaRef.current?.focus();
  };

  const triggerSuggestions = (toggle = false) => {
    const textarea = textareaRef.current;
    const offset = textarea ? textarea.selectionStart : cursorOffset;
    onCursorChange(offset);
    if (toggle && open) {
      setOpen(false);
      return;
    }
    const fresh = getYamlCompletions(source, offset);
    setActiveIndex(0);
    setOpen(fresh.suggestions.length > 0);
    textarea?.focus();
  };

  const handleIndent = (shiftKey: boolean) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;

    if (!shiftKey && start === end) {
      const next = `${source.slice(0, start)}  ${source.slice(end)}`;
      const caret = start + 2;
      pendingSelectionRef.current = { start: caret, end: caret };
      onChange(next);
      onCursorChange(caret);
      return;
    }

    const startLine = cursorPositionAt(source, start).line;
    const endLine = cursorPositionAt(source, end).line;
    const rangeStart = lineOffsets(source, startLine).start;
    const rangeEnd = lineOffsets(source, endLine).end;
    const block = source.slice(rangeStart, rangeEnd);
    const lines = block.split('\n');
    let firstDelta = 0;
    let totalDelta = 0;

    const updatedLines = lines.map((line, idx) => {
      if (shiftKey) {
        const remove = line.startsWith('  ') ? 2 : line.startsWith(' ') || line.startsWith('\t') ? 1 : 0;
        if (idx === 0) firstDelta = -remove;
        totalDelta -= remove;
        return line.slice(remove);
      }
      if (idx === 0) firstDelta = 2;
      totalDelta += 2;
      return `  ${line}`;
    });

    const next = `${source.slice(0, rangeStart)}${updatedLines.join('\n')}${source.slice(rangeEnd)}`;
    const nextStart = Math.max(rangeStart, start + firstDelta);
    const nextEnd = Math.max(nextStart, end + totalDelta);
    pendingSelectionRef.current = { start: nextStart, end: nextEnd };
    onChange(next);
    onCursorChange(nextStart);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.altKey) && !event.metaKey && (event.key === ' ' || event.code === 'Space')) {
      event.preventDefault();
      setTabMovesFocus(false);
      triggerSuggestions(false);
      return;
    }

    if (showSuggestions) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex(prev => (prev + 1) % suggestions.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex(prev => (prev - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        const chosen = suggestions[clampedActive];
        if (chosen) applySuggestion(chosen);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        return;
      }
    }

    if (event.key === 'Escape') {
      setTabMovesFocus(true);
      return;
    }

    if (event.key === 'Tab') {
      if (tabMovesFocus) {
        setTabMovesFocus(false);
        return;
      }
      event.preventDefault();
      handleIndent(event.shiftKey);
      return;
    }

    if (tabMovesFocus && !['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) {
      setTabMovesFocus(false);
    }
  };

  const applyGuidedInsert = (result: GuidedInsertResult) => {
    pendingSelectionRef.current = { start: result.caret, end: result.caret };
    onChange(result.value);
    onCursorChange(result.caret);
    setOpen(false);
    setTabMovesFocus(false);
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.focus();
      const { line } = cursorPositionAt(result.value, result.caret);
      const style = typeof getComputedStyle === 'function' ? getComputedStyle(textarea) : null;
      const lineHeight = parseFloat(style?.lineHeight ?? '') || 21;
      textarea.scrollTop = Math.max(0, (line - 4) * lineHeight);
    }
  };

  return <div className="panel editor">
    <div className="editor__bar">
      <label htmlFor={editorId}><b>mechanism.yaml</b></label>
      <div className="editor__bar-meta">
        <span className="editor__cursor" aria-label={`Line ${cursor.line}, column ${cursor.column}`}>
          Ln {cursor.line}, Col {cursor.column}
        </span>
        <button
          type="button"
          className="editor__assist-btn"
          aria-pressed={showSuggestions}
          title="YAML suggestions (Ctrl+Space)"
          onMouseDown={event => event.preventDefault()}
          onClick={() => triggerSuggestions(true)}
        >
          Suggest
        </button>
        <i className={hasError ? 'invalid' : ''}>{hasError ? 'Invalid' : 'Valid'}</i>
      </div>
    </div>

    <GuidedBuilder source={source} cursorOffset={cursorOffset} onApply={applyGuidedInsert} />

    <div className="editor__body">
      <textarea
        id={editorId}
        ref={textareaRef}
        value={source}
        spellCheck="false"
        aria-invalid={hasError}
        aria-autocomplete="list"
        aria-controls={showSuggestions ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
        onChange={event => {
          const next = event.target.value;
          const nextOffset = event.target.selectionStart ?? next.length;
          onChange(next);
          onCursorChange(nextOffset);
          setTabMovesFocus(false);
          if (document.activeElement === event.target) {
            const nextCompletion = getYamlCompletions(next, nextOffset);
            if (nextCompletion.autoTrigger) {
              setActiveIndex(0);
              setOpen(true);
            } else if (open && nextCompletion.suggestions.length === 0) {
              setOpen(false);
            }
          }
        }}
        onClick={event => {
          onCursorChange(event.currentTarget.selectionStart);
          setOpen(false);
          setTabMovesFocus(false);
        }}
        onKeyUp={event => {
          if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)
            || (!showSuggestions && (event.key === 'ArrowUp' || event.key === 'ArrowDown'))) {
            onCursorChange(event.currentTarget.selectionStart);
          }
        }}
        onSelect={event => {
          const pos = event.currentTarget.selectionStart;
          if (pos !== cursorOffset) onCursorChange(pos);
        }}
        onBlur={() => {
          setOpen(false);
          setTabMovesFocus(false);
        }}
        onKeyDown={onKeyDown}
      />

      {showSuggestions && <div className="editor__suggestions">
        <ul ref={listRef} id={listboxId} role="listbox" aria-label="YAML suggestions">
          {suggestions.map((item, index) => <li
            key={`${item.kind}:${item.label}`}
            id={`${listboxId}-opt-${index}`}
            role="option"
            aria-selected={index === clampedActive}
            onMouseDown={event => { event.preventDefault(); applySuggestion(item); }}
            onMouseEnter={() => setActiveIndex(index)}
          >
            <div className="editor__suggestion-head">
              <code>{item.label}</code>
              <span className={`editor__badge editor__badge--${item.kind}`}>{item.detail ?? item.kind}</span>
            </div>
            {item.description && <small>{item.description}</small>}
          </li>)}
        </ul>
        <div className="editor__suggestions-hint">
          <span>↑↓ navigate · Enter/Tab insert · Esc close</span>
        </div>
      </div>}
    </div>

    <div className="editor__context" aria-live="polite">
      <div className="editor__context-help">
        {completion.context ? <>
          <strong>{completion.context.title}</strong>
          {completion.context.description && <span>{completion.context.description}</span>}
          {completion.context.requiredFields && completion.context.requiredFields.length > 0 && (
            <span className="editor__context-req">Required: {completion.context.requiredFields.join(', ')}</span>
          )}
        </> : <span>Schema-aware YAML editor</span>}
      </div>
      <span className={tabMovesFocus ? 'editor__shortcut editor__shortcut--active' : 'editor__shortcut'}>
        {tabMovesFocus ? 'Tab now moves focus' : 'Ctrl+Space suggest · Esc, Tab to leave'}
      </span>
    </div>
  </div>;
}

interface DiagnosticsPanelProps {
  diagnostics: readonly YamlDiagnostic[];
  onSelect(diagnostic: YamlDiagnostic): void;
}

export function DiagnosticsPanel({ diagnostics, onSelect }: DiagnosticsPanelProps) {
  return <div className="panel error diagnostics" role="alert">
    <div className="diagnostics__header">
      <strong>{diagnostics.length === 1 ? '1 YAML issue' : `${diagnostics.length} YAML issues`}</strong>
      <span>Select an issue to jump to its line</span>
    </div>
    <ul className="diagnostics__list">
      {diagnostics.map((diag, index) => <li key={`${diag.line}:${diag.column}:${index}`}>
        <button type="button" className="diagnostics__item" onClick={() => onSelect(diag)}>
          <span className="diagnostics__loc">Line {diag.line}{diag.column > 1 ? `:${diag.column}` : ''}</span>
          <span className="diagnostics__msg">{diag.message}</span>
        </button>
      </li>)}
    </ul>
  </div>;
}
