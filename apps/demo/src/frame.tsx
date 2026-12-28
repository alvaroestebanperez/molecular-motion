import { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { instanceDefinition } from '@molecular-motion/core';
import { mechanismReservation } from '@molecular-motion/svg';
import { MechanismStage, PlaybackControls, useMechanismPlayer, useMolecularMotionStyles } from '@molecular-motion/react';
import { EXAMPLES, PROTEIN_VISUALS } from './examples';
import { frameOptions, openFrame } from './iframe';
import { Logo } from './Logo';
import { ThreeFigure, useStageView, ViewSwitch } from './ThreeFigure';
import './frame.css';

const options = frameOptions(location.search);
if (options.theme !== 'auto') document.documentElement.dataset.theme = options.theme;

type Frame = Awaited<ReturnType<typeof openFrame>>;

function Player({ definition, stepIndex, edit }: Frame) {
  const player = useMechanismPlayer(definition, {
    initialStep: stepIndex,
    autoplay: options.autoplay && !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  const view = useStageView({ initial: options.view, remember: false });
  const [selected, setSelected] = useState<string | null>(null);
  const reservation = useMemo(() => mechanismReservation(player.mechanism), [player.mechanism]);
  const actor = selected ? instanceDefinition(definition, selected) : undefined;
  const { step } = player.snapshot;
  const navigate = useCallback((direction: -1 | 1) => {
    player.setPlaying(false);
    direction === 1 ? player.next() : player.previous();
  }, [player]);
  useEffect(() => { setSelected(null); }, [player.stepIndex]);
  useEffect(() => { document.title = definition.mechanism.name + ' · Molecular Motion'; }, [definition]);

  return <>
    <header aria-live={player.playing ? 'off' : 'polite'}>
      <div><p>{definition.mechanism.name}</p><h1>{step.title}</h1></div>
      <div className="frame__meta">
        <ViewSwitch view={view} onChange={() => setSelected(null)} />
        <span className="frame__count">Step {player.stepIndex + 1} / {player.length}</span>
      </div>
    </header>
    {view.three ? <ThreeFigure
      three={view.three}
      snapshot={player.snapshot}
      proteinVisuals={PROTEIN_VISUALS[definition.mechanism.id]}
      reservation={reservation}
      selectedActor={selected}
      onSelectActor={setSelected}
      onNavigate={navigate}
      onError={view.fail}
    /> : <MechanismStage mechanism={player.mechanism} stepIndex={player.stepIndex} ghosts={player.upcoming}
      proteinVisuals={PROTEIN_VISUALS[definition.mechanism.id]} selectedActor={selected} onSelectActor={setSelected}
      onNavigate={navigate} />}
    {actor && <div role="status"><strong>{actor.label ?? actor.id}</strong>{actor.description && ' — ' + actor.description}</div>}
    {options.controls ? <PlaybackControls player={player} /> : options.autoplay &&
      <button className="pause" type="button" onClick={() => {
        if (!player.playing && player.stepIndex === player.length - 1) player.goTo(0);
        player.setPlaying(!player.playing);
      }}>{player.playing ? 'Pause' : 'Play'}</button>}
    <footer>
      <a href="/" target="_blank" rel="noopener noreferrer"><Logo />Made with Molecular Motion</a>
      <a href={edit} target="_blank" rel="noopener noreferrer">Edit<span> in Playground</span> ↗</a>
    </footer>
  </>;
}

function FramePage({ hash }: { hash: string }) {
  useMolecularMotionStyles();
  const [frame, setFrame] = useState<Frame>();
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    openFrame(hash, EXAMPLES).then(
      result => { if (!cancelled) setFrame(result); },
      reason => { if (!cancelled) setError(reason.message); },
    );
    return () => { cancelled = true; };
  }, [hash]);

  return <main>{frame ? <Player {...frame} /> : <div className="message">
    {error ? <><p role="alert">{error}</p><a href="/app/" target="_blank" rel="noopener noreferrer">Open Molecular Motion ↗</a></>
      : <p role="status">Opening mechanism…</p>}
  </div>}</main>;
}

const root = createRoot(document.getElementById('root')!);
const render = () => root.render(<FramePage key={location.hash} hash={location.hash} />);
window.addEventListener('hashchange', render);
render();
