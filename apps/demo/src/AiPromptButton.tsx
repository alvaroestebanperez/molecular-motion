import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { buildAiPrompt } from './ai-prompt';

/**
 * Discreet Playground action that copies a schema-aware AI authoring prompt
 * to the clipboard, with an accessible status announcement and manual-select fallback.
 */
export function AiPromptButton() {
  const prompt = useMemo(() => buildAiPrompt(), []);
  const [status, setStatus] = useState('');
  const [fallbackOpen, setFallbackOpen] = useState(false);

  const handleCopy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(prompt);
      setStatus('AI prompt copied.');
    } catch {
      setFallbackOpen(true);
      setStatus('Copy the selected AI prompt manually.');
    }
  };

  return <>
    <button
      type="button"
      className="playground__secondary-btn ai-prompt-btn"
      onClick={handleCopy}
    >
      Copy AI prompt
    </button>
    <span className="ai-prompt__status" role="status" aria-live="polite">{status}</span>
    {fallbackOpen && <AiPromptFallbackDialog
      prompt={prompt}
      onClose={() => setFallbackOpen(false)}
    />}
  </>;
}

function AiPromptFallbackDialog({ prompt, onClose }: { prompt: string; onClose(): void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
    textareaRef.current?.focus();
    textareaRef.current?.select();
  }, []);

  return <dialog
    ref={dialogRef}
    className="share-dialog ai-prompt-dialog"
    aria-labelledby={titleId}
    onClose={onClose}
  >
    <div className="share-dialog__heading">
      <h2 id={titleId}>AI authoring prompt</h2>
      <button type="button" aria-label="Close" onClick={() => dialogRef.current?.close()}>×</button>
    </div>
    <p>Clipboard access was unavailable. Copy the selected prompt below and paste it into your AI assistant.</p>
    <div className="share-dialog__link share-dialog__code">
      <textarea
        ref={textareaRef}
        aria-label="AI prompt"
        rows={8}
        readOnly
        value={prompt}
        onFocus={event => event.currentTarget.select()}
      />
    </div>
    <div role="status">Copy the selected AI prompt manually.</div>
  </dialog>;
}
