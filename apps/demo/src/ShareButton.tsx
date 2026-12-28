import type { MechanismDefinition } from '@molecular-motion/core';
import { useEffect, useRef, useState } from 'react';
import { frameCode, frameUrl, type FrameOptions } from './iframe';
import { shareUrl, type SharedMechanism, type ShareExample } from './share';

interface Props extends SharedMechanism {
  examples: readonly ShareExample[];
  definition: MechanismDefinition | null;
}

/** Capture the step when Share is clicked, even if playback continues while the dialog is open. */
export function ShareButton({ source, stepIndex, examples, definition }: Props) {
  const [snapshot, setSnapshot] = useState<SharedMechanism | null>(null);
  return <>
    <button className="share" type="button" disabled={!definition} aria-haspopup="dialog" onClick={() => setSnapshot({ source, stepIndex })}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M10 13a5 5 0 0 0 7.5.5l4-4a5 5 0 0 0-7-7L12 5M14 11a5 5 0 0 0-7.5-.5l-4 4a5 5 0 0 0 7 7L12 19" />
      </svg>
      Share
    </button>
    {snapshot && definition && <ShareDialog definition={definition} snapshot={snapshot} examples={examples} onClose={() => setSnapshot(null)} />}
  </>;
}

interface DialogProps {
  snapshot: SharedMechanism;
  definition: MechanismDefinition;
  examples: Props['examples'];
  onClose(): void;
}

function ShareDialog({ snapshot, examples, definition, onClose }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [embed, setEmbed] = useState(false);
  const [start, setStart] = useState(snapshot.stepIndex);
  const [options, setOptions] = useState<FrameOptions>({ theme: 'auto', view: '3d', autoplay: false, controls: true });
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const builtIn = examples.some(example => example.source === snapshot.source);
  const stepIndex = embed ? start : snapshot.stepIndex;

  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  useEffect(() => {
    let cancelled = false;
    setUrl('');
    setError('');
    shareUrl({ source: snapshot.source, stepIndex }, examples, window.location.href).then(
      link => { if (!cancelled) setUrl(link); },
      reason => { if (!cancelled) setError(reason.message); },
    );
    return () => { cancelled = true; };
  }, [snapshot.source, stepIndex, examples]);

  const preview = embed && url ? frameUrl(url, options) : '';
  const value = preview ? frameCode(preview, definition.mechanism.name) : url;
  return <dialog className="share-dialog" ref={dialog} onClose={onClose} aria-labelledby="share-title">
    <div className="share-dialog__heading">
      <h3 id="share-title">Share mechanism</h3>
      <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
    </div>
    <div className="segmented" role="group" aria-label="Share format">
      <button type="button" aria-pressed={!embed} onClick={() => setEmbed(false)}>Link</button>
      <button type="button" aria-pressed={embed} onClick={() => setEmbed(true)}>Embed</button>
    </div>
    {embed ? <div className="share-options">
      <label>Start at
        <select value={start} onChange={event => setStart(Number(event.target.value))}>
          {definition.steps.map((step, index) => <option key={step.id} value={index}>{index + 1}. {step.title}</option>)}
        </select>
      </label>
      <label>Theme
        <select value={options.theme} onChange={event => setOptions({ ...options, theme: event.target.value as FrameOptions['theme'] })}>
          <option value="auto">Auto</option><option value="light">Light</option><option value="dark">Dark</option>
        </select>
      </label>
      <label>View
        <select value={options.view} onChange={event => setOptions({ ...options, view: event.target.value as FrameOptions['view'] })}>
          <option value="3d">3D</option><option value="2d">2D</option>
        </select>
      </label>
      <label><input type="checkbox" checked={options.controls} onChange={event => setOptions({ ...options, controls: event.target.checked })} /> Show controls</label>
      <label><input type="checkbox" checked={options.autoplay} onChange={event => setOptions({ ...options, autoplay: event.target.checked })} /> Autoplay</label>
    </div> : <p>Opens step {stepIndex + 1} in the Playground as an editable copy.</p>}
    {!builtIn && <p>Anyone with {embed ? 'the embed code' : 'the link'} can read your full YAML, including comments. Remove private notes before sharing.</p>}
    {error ? <p role="alert">{error}</p> :
      <CopyField key={value} value={value} embed={embed} preview={preview} />}
  </dialog>;
}

function CopyField({ value, embed, preview }: { value: string; embed: boolean; preview: string }) {
  const field = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setStatus(embed ? 'Code copied.' : 'Link copied.');
    } catch {
      const input = field.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
      input?.focus();
      input?.select();
      setStatus('Copy the selected ' + (embed ? 'code' : 'link') + ' manually.');
    }
  };

  return <>
    <div className={embed ? 'share-dialog__link share-dialog__code' : 'share-dialog__link'} ref={field}>
      {embed ? <textarea aria-label="Embed code" rows={4} readOnly value={value} placeholder="Preparing code…" onFocus={event => event.currentTarget.select()} />
        : <input aria-label="Share link" readOnly value={value} placeholder="Preparing link…" onFocus={event => event.currentTarget.select()} />}
      {preview && <a href={preview} target="_blank" rel="noopener noreferrer">Preview ↗</a>}
      <button type="button" disabled={!value} onClick={copy}>{embed ? 'Copy code' : 'Copy link'}</button>
    </div>
    <div role="status">{status}</div>
  </>;
}
