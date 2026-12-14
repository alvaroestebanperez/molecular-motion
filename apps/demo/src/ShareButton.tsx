import { useEffect, useRef, useState } from 'react';
import { shareUrl, type SharedMechanism, type ShareExample } from './share';

interface Props extends SharedMechanism {
  examples: readonly ShareExample[];
  disabled?: boolean;
}

/** Capture the step when Share is clicked, even if playback continues while the dialog is open. */
export function ShareButton({ source, stepIndex, examples, disabled }: Props) {
  const [snapshot, setSnapshot] = useState<SharedMechanism | null>(null);
  return <>
    <button className="share" type="button" disabled={disabled} aria-haspopup="dialog" onClick={() => setSnapshot({ source, stepIndex })}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M10 13a5 5 0 0 0 7.5.5l4-4a5 5 0 0 0-7-7L12 5M14 11a5 5 0 0 0-7.5-.5l-4 4a5 5 0 0 0 7 7L12 19" />
      </svg>
      Share
    </button>
    {snapshot && <ShareDialog snapshot={snapshot} examples={examples} onClose={() => setSnapshot(null)} />}
  </>;
}

function ShareDialog({ snapshot, examples, onClose }: { snapshot: SharedMechanism; examples: Props['examples']; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const builtIn = examples.some(example => example.source === snapshot.source);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    let cancelled = false;
    shareUrl(snapshot, examples, window.location.href).then(
      link => { if (!cancelled) setUrl(link); },
      reason => { if (!cancelled) setError(reason.message); },
    );
    return () => { cancelled = true; };
  }, [snapshot, examples]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus('Link copied.');
    } catch {
      input.current?.focus();
      input.current?.select();
      setStatus('Copy the selected link manually.');
    }
  };

  return <dialog className="share-dialog" ref={dialog} onClose={onClose} aria-labelledby="share-title">
    <div className="share-dialog__heading">
      <h3 id="share-title">Share mechanism</h3>
      <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
    </div>
    {error ? <p role="alert">{error}</p> : <>
      <p>Opens step {snapshot.stepIndex + 1} in the Playground. {builtIn
        ? 'Anyone with the link can edit a copy of this example.'
        : 'Anyone with the link can read and edit a copy of your full YAML, including comments. Remove private notes before sharing.'}</p>
      <div className="share-dialog__link">
        <input ref={input} aria-label="Share link" readOnly value={url} placeholder="Preparing link…" onFocus={event => event.currentTarget.select()} />
        <button type="button" disabled={!url} onClick={copy}>Copy link</button>
      </div>
      <div role="status">{status}</div>
    </>}
  </dialog>;
}
