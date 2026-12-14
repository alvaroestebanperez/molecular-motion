import { useEffect, useRef, useState } from 'react';
import type { MechanismDefinition } from '@molecular-motion/core';
import { PROTEIN_VISUALS } from '../examples';
import { exportMovie, sizes, videoFormat, type Format } from './encode';
import type { Clip } from './frames';

type Download = (blob: Blob, name: string) => void;

export function MovieButton({ definition, download }: { definition: MechanismDefinition | null; download: Download }) {
  const [open, setOpen] = useState(false);
  return <>
    <button className="movie" type="button" disabled={!definition} aria-haspopup="dialog" onClick={() => setOpen(true)}>GIF / Video</button>
    {open && definition && <MovieDialog definition={definition} download={download} close={() => setOpen(false)} />}
  </>;
}

function MovieDialog({ definition, download, close }: { definition: MechanismDefinition; download: Download; close(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const job = useRef<AbortController | null>(null);
  const [video, setVideo] = useState<Format | null>();
  const [format, setFormat] = useState<Format>('gif');
  const [clip, setClip] = useState<Clip>(() => ({
    first: 0, last: definition.steps.length - 1, seconds: 2, captions: true,
    theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  }));
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const busy = progress !== null;
  const { width, height } = sizes[format];
  const duration = (clip.last - clip.first + 1) * clip.seconds;

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    videoFormat().then(setVideo, () => setVideo(null));
    return () => job.current?.abort();
  }, []);

  const run = async () => {
    const controller = new AbortController();
    job.current = controller;
    setProgress(0);
    setSaved('');
    setError('');
    try {
      const file = await exportMovie(definition, PROTEIN_VISUALS[definition.mechanism.id], clip, format, controller.signal, setProgress);
      if (controller.signal.aborted) return;
      const name = `${definition.mechanism.id}-${clip.first + 1}-${clip.last + 1}.${format}`;
      download(file, name);
      setSaved(name);
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Export failed. Try a shorter clip.');
    } finally {
      job.current = null;
      setProgress(null);
    }
  };

  const steps = definition.steps.map((step, index) => <option key={step.id} value={index}>{index + 1}. {step.title}</option>);
  return <dialog className="share-dialog movie-dialog" ref={dialog} onClose={close} onCancel={() => job.current?.abort()} aria-labelledby="movie-title">
    <div className="share-dialog__heading">
      <h3 id="movie-title">Export animation</h3>
      <button type="button" aria-label="Close" onClick={() => { job.current?.abort(); dialog.current?.close(); }}>×</button>
    </div>
    <fieldset disabled={busy} onChange={() => { setError(''); setSaved(''); }}>
      <div className="segmented" role="group" aria-label="File format">
        <button type="button" aria-pressed={format === 'gif'} onClick={() => { setFormat('gif'); setSaved(''); setError(''); }}>Animated GIF</button>
        <button type="button" aria-pressed={format !== 'gif'} disabled={!video} onClick={() => { if (video) setFormat(video); setSaved(''); setError(''); }}>
          {video ? video.toUpperCase() + ' video' : 'Video'}
        </button>
      </div>
      {video === null && <p>Video encoding is unavailable in this browser. You can still export a GIF.</p>}
      <div className="share-options">
        <label>From step
          <select value={clip.first} onChange={event => {
            const first = Number(event.target.value);
            setClip({ ...clip, first, last: Math.max(first, clip.last) });
          }}>{steps}</select>
        </label>
        <label>Through step
          <select value={clip.last} onChange={event => {
            const last = Number(event.target.value);
            setClip({ ...clip, last, first: Math.min(last, clip.first) });
          }}>{steps}</select>
        </label>
        <label>Time per step
          <select value={clip.seconds} onChange={event => setClip({ ...clip, seconds: Number(event.target.value) })}>
            {[1, 2, 3, 4].map(seconds => <option key={seconds} value={seconds}>{seconds} s</option>)}
          </select>
        </label>
        <label>Theme
          <select value={clip.theme} onChange={event => setClip({ ...clip, theme: event.target.value === 'dark' ? 'dark' : 'light' })}>
            <option value="light">Light</option><option value="dark">Dark</option>
          </select>
        </label>
      </div>
      <label><input type="checkbox" checked={clip.captions} onChange={event => setClip({ ...clip, captions: event.target.checked })} /> Include step titles</label>
    </fieldset>
    <p>{width} × {height} px · {duration} s · {format === 'gif' ? 'Loops forever' : 'Silent video'}</p>
    {busy && <progress aria-label="Export progress" max="1" value={progress} />}
    <div className="share-dialog__link">
      {busy ? <button type="button" onClick={() => job.current?.abort()}>Cancel export</button>
        : <button type="button" onClick={run}>Download {format.toUpperCase()}</button>}
    </div>
    <div role="status">{busy ? progress === 1 ? 'Finishing…' : `Rendering ${Math.floor(progress * 100)}%` : saved && `Download started: ${saved}`}</div>
    {error && <p role="alert">{error}</p>}
  </dialog>;
}
