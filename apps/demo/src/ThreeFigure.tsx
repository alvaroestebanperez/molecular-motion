import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { instanceDefinition, type MechanismDefinition, type MechanismSnapshot } from '@molecular-motion/core';
import { buildSvgScene, mechanismReservation, type LayoutReservation, type ProteinActorVisuals } from '@molecular-motion/svg';
import { MechanismStage, PlaybackControls, useMechanismPlayer, useMolecularMotionStyles } from '@molecular-motion/react';
import type { ThreeStage } from '@molecular-motion/three';

/** The renderer and three.js itself: a separate chunk, only fetched when 3D is active. */
type Three = typeof import('@molecular-motion/three');

const VIEW_KEY = 'molecular-motion:view';
const LOAD_ERROR = 'The 3D view could not be loaded. Try again.';
const NO_WEBGL = 'This browser cannot draw in 3D (WebGL 2 is unavailable).';

let threePromise: Promise<Three> | null = null;
const loadThree = () => (threePromise ??= import('@molecular-motion/three').catch(error => {
  threePromise = null;
  throw error;
}));

const stored = (fallback: boolean) => {
  try {
    const saved = localStorage.getItem(VIEW_KEY);
    return saved === '2d' ? false : saved === '3d' ? true : fallback;
  } catch {
    return fallback;
  }
};

export interface StageViewOptions {
  /** Starting view when no preference is stored (or when `remember` is false). Defaults to `'3d'`. */
  initial?: '2d' | '3d';
  /** Read and write the reader's choice in `localStorage`. Defaults to `true`. */
  remember?: boolean;
}

export interface StageView {
  /** The reader wants 3D. */
  wanted: boolean;
  /** Set once 3D can be drawn; until then the SVG stays on show. */
  three: Three | null;
  error: string;
  choose(wanted: boolean): void;
  /** Go back to 2D and explain why if the reader asked for 3D explicitly. */
  fail(message?: string): void;
}

/** Which renderer draws the stage. Defaults to 3D with automatic fallback to SVG without WebGL. */
export function useStageView({ initial = '3d', remember = true }: StageViewOptions = {}): StageView {
  const defaultWanted = initial === '3d';
  const [wanted, setWanted] = useState(() => remember ? stored(defaultWanted) : defaultWanted);
  const [three, setThree] = useState<Three | null>(null);
  const [error, setError] = useState('');
  const explicit = useRef(false);

  const choose = useCallback((next: boolean) => {
    explicit.current = true;
    setWanted(next);
    setError('');
    if (remember) {
      try { localStorage.setItem(VIEW_KEY, next ? '3d' : '2d'); } catch { /* storage unavailable */ }
    }
  }, [remember]);

  const fail = useCallback((message = NO_WEBGL) => {
    setWanted(false);
    setError(explicit.current ? message : '');
    if (remember && explicit.current) {
      try { localStorage.setItem(VIEW_KEY, '2d'); } catch { /* storage unavailable */ }
    }
  }, [remember]);

  useEffect(() => {
    if (!wanted || three) return;
    let cancelled = false;
    loadThree().then(
      module => { if (!cancelled) module.isWebGLAvailable() ? setThree(module) : fail(); },
      () => { if (!cancelled) fail(LOAD_ERROR); },
    );
    return () => { cancelled = true; };
  }, [wanted, three, fail]);

  return { wanted, three: wanted ? three : null, error, choose, fail };
}

export function ViewSwitch({ view, onChange }: { view: StageView; onChange(): void }) {
  const loading = view.wanted && !view.three;
  const choose = (wanted: boolean) => { if (wanted !== view.wanted) { view.choose(wanted); onChange(); } };
  return <div className="view-switch">
    <div className="segmented" role="group" aria-label="Figure view">
      <button type="button" aria-pressed={!view.wanted} onClick={() => choose(false)}>2D</button>
      <button type="button" aria-pressed={view.wanted} aria-busy={loading} onClick={() => choose(true)}>3D</button>
    </div>
    <span role="status">{loading ? 'Loading 3D…' : view.error}</span>
  </div>;
}

interface ThreeFigureProps {
  three: Three;
  snapshot: MechanismSnapshot;
  proteinVisuals?: ProteinActorVisuals;
  reservation?: LayoutReservation;
  selectedActor?: string | null;
  onSelectActor?: (actorId: string | null) => void;
  zoom?: boolean;
  note?: string;
  /** Called for ←/→ while the figure has focus. */
  onNavigate(direction: -1 | 1): void;
  onError(): void;
}

/** The current step drawn by `@molecular-motion/three`, moving from one step to the next. */
export function ThreeFigure({
  three,
  snapshot,
  proteinVisuals,
  reservation,
  selectedActor = null,
  onSelectActor,
  zoom = false,
  note = 'Drag sideways to turn the figure.',
  onNavigate,
  onError,
}: ThreeFigureProps) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<ThreeStage | null>(null);
  const onSelectRef = useRef(onSelectActor);
  onSelectRef.current = onSelectActor;
  const scene = useMemo(() => buildSvgScene(snapshot, { proteinVisuals, reservation }), [snapshot, proteinVisuals, reservation]);

  useEffect(() => {
    // A browser may announce WebGL and still refuse a context, e.g. with too many already open.
    try {
      stage.current = new three.ThreeStage(host.current!, {
        zoom,
        onSelectActor: actorId => onSelectRef.current?.(actorId),
      });
    } catch { onError(); }
    return () => { stage.current?.dispose(); stage.current = null; };
  }, [three, zoom, onError]);
  useEffect(() => { stage.current?.show(scene); }, [scene]);
  useEffect(() => { stage.current?.selectActor?.(selectedActor ?? null); }, [selectedActor, scene]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget || (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft')) return;
    event.preventDefault();
    onNavigate(event.key === 'ArrowRight' ? 1 : -1);
  };
  return <div className="viewer__three" role="group" aria-label="3D figure" aria-roledescription="mechanism viewer"
    aria-keyshortcuts="ArrowLeft ArrowRight" tabIndex={0} onKeyDown={onKeyDown}>
    <div className="viewer__three-figure" ref={host} />
    <p>{note}
      <button type="button" onClick={() => stage.current?.resetView()}>Front view</button></p>
  </div>;
}

export interface InteractiveMechanismProps {
  definition: MechanismDefinition;
  initialStep?: number | string;
  autoplay?: boolean;
  loop?: boolean;
  stepDuration?: number;
  controls?: boolean;
  proteinVisuals?: ProteinActorVisuals;
  className?: string;
  onStepChange?: (snapshot: MechanismSnapshot) => void;
}

/** Self-contained player with a 2D/3D switch, defaulting to 3D with automatic SVG fallback. */
export function InteractiveMechanism({
  definition,
  initialStep,
  autoplay,
  loop,
  stepDuration,
  controls = true,
  proteinVisuals,
  className = '',
  onStepChange,
}: InteractiveMechanismProps) {
  useMolecularMotionStyles();
  const player = useMechanismPlayer(definition, { initialStep, autoplay, loop, stepDuration, onStepChange });
  const view = useStageView();
  const [selectedActor, setSelectedActor] = useState<string | null>(null);
  const reservation = useMemo(() => mechanismReservation(player.mechanism), [player.mechanism]);
  const { snapshot } = player;
  const selected = selectedActor ? instanceDefinition(snapshot.definition, selectedActor) : undefined;
  const navigate = useCallback((direction: -1 | 1) => {
    player.setPlaying(false);
    direction === 1 ? player.next() : player.previous();
  }, [player]);

  useEffect(() => { setSelectedActor(null); }, [player.stepIndex]);

  return <section className={`mm-player mm-player--switchable ${className}`.trim()} aria-label={definition.mechanism.name}>
    <header className="mm-player__header" aria-live="polite">
      <div className="mm-player__bar">
        <p className="mm-player__eyebrow">Step {player.stepIndex + 1}/{player.length}</p>
        <ViewSwitch view={view} onChange={() => setSelectedActor(null)} />
      </div>
      <h2>{snapshot.step.title}</h2>
      {(snapshot.step.summary ?? snapshot.step.description) && <p>{snapshot.step.summary ?? snapshot.step.description}</p>}
    </header>
    {view.three ? <ThreeFigure
      three={view.three}
      snapshot={snapshot}
      proteinVisuals={proteinVisuals}
      reservation={reservation}
      selectedActor={selectedActor}
      onSelectActor={setSelectedActor}
      onNavigate={navigate}
      onError={view.fail}
    /> : <MechanismStage
      mechanism={player.mechanism}
      stepIndex={player.stepIndex}
      ghosts={player.upcoming}
      proteinVisuals={proteinVisuals}
      selectedActor={selectedActor}
      onSelectActor={setSelectedActor}
      onNavigate={navigate}
    />}
    {selected && <p className="mm-player__header" role="status"><strong>{selected.label ?? selected.id}</strong>{selected.description && ` — ${selected.description}`}</p>}
    {controls && <PlaybackControls player={player} />}
  </section>;
}
