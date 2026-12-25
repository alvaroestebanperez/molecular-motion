import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { MechanismSnapshot } from '@molecular-motion/core';
import { buildSvgScene, type LayoutReservation, type ProteinActorVisuals } from '@molecular-motion/svg';
import type { ThreeStage } from '@molecular-motion/three';

/** The renderer and three.js itself: a separate chunk, only fetched by readers who ask for 3D. */
type Three = typeof import('@molecular-motion/three');

const VIEW_KEY = 'molecular-motion:view';
const LOAD_ERROR = 'The 3D view could not be loaded. Try again.';
const NO_WEBGL = 'This browser cannot draw in 3D (WebGL 2 is unavailable).';

const stored = () => { try { return localStorage.getItem(VIEW_KEY) === '3d'; } catch { return false; } };

export interface StageView {
  /** The reader wants 3D. */
  wanted: boolean;
  /** Set once 3D can be drawn; until then the SVG stays on show. */
  three: Three | null;
  error: string;
  choose(wanted: boolean): void;
  /** Go back to 2D and say why. */
  fail(message?: string): void;
}

/** Which renderer draws the stage. The choice is remembered between visits. */
export function useStageView(): StageView {
  const [wanted, setWanted] = useState(stored);
  const [three, setThree] = useState<Three | null>(null);
  const [error, setError] = useState('');
  const choose = useCallback((next: boolean) => {
    setWanted(next);
    setError('');
    try { localStorage.setItem(VIEW_KEY, next ? '3d' : '2d'); } catch { /* storage unavailable */ }
  }, []);
  const fail = useCallback((message = NO_WEBGL) => { choose(false); setError(message); }, [choose]);

  useEffect(() => {
    if (!wanted || three) return;
    let cancelled = false;
    import('@molecular-motion/three').then(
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
  /** Called for ←/→ while the figure has focus. */
  onNavigate(direction: -1 | 1): void;
  onError(): void;
}

/** The current step drawn by `@molecular-motion/three`, moving from one step to the next. */
export function ThreeFigure({ three, snapshot, proteinVisuals, reservation, onNavigate, onError }: ThreeFigureProps) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<ThreeStage | null>(null);
  const scene = useMemo(() => buildSvgScene(snapshot, { proteinVisuals, reservation }), [snapshot, proteinVisuals, reservation]);

  useEffect(() => {
    // A browser may announce WebGL and still refuse a context, e.g. with too many already open.
    try { stage.current = new three.ThreeStage(host.current!); } catch { onError(); }
    return () => { stage.current?.dispose(); stage.current = null; };
  }, [three, onError]);
  useEffect(() => { stage.current?.show(scene); }, [scene]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget || (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft')) return;
    event.preventDefault();
    onNavigate(event.key === 'ArrowRight' ? 1 : -1);
  };
  return <div className="viewer__three" role="group" aria-label="3D figure" aria-roledescription="mechanism viewer"
    aria-keyshortcuts="ArrowLeft ArrowRight" tabIndex={0} onKeyDown={onKeyDown}>
    <div className="viewer__three-figure" ref={host} />
    <p>Drag sideways to turn the figure. Downloads use the 2D view.
      <button type="button" onClick={() => stage.current?.resetView()}>Front view</button></p>
  </div>;
}
