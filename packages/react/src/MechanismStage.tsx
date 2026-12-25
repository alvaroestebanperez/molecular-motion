import { useEffect, useId, useInsertionEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { CompiledMechanism } from '@molecular-motion/core';
import { buildSvgScene, mechanismReservation, membraneSceneCss, molecularMotionCss, renderSvg, type ProteinActorVisuals } from '@molecular-motion/svg';
import { actorAt, canvasFor, createFigure, textScaleFor, type Figure } from '@molecular-motion/svg/dom';
import { uiCss } from './styles';

/** Inject the renderer and UI styles once per document. */
export function useMolecularMotionStyles() {
  useInsertionEffect(() => {
    if (typeof document === 'undefined' || document.getElementById('molecular-motion-styles')) return;
    const style = document.createElement('style');
    style.id = 'molecular-motion-styles';
    style.textContent = molecularMotionCss + membraneSceneCss + uiCss;
    document.head.appendChild(style);
  }, []);
}

export interface MechanismStageProps {
  mechanism: CompiledMechanism;
  stepIndex: number;
  /** Actors to draw out of focus (e.g. `player.upcoming`). */
  ghosts?: readonly string[];
  selectedActor?: string | null;
  onSelectActor?: (actorId: string | null) => void;
  /** Presentation choice for protein and complex actors, by actor id. Keep the reference stable between renders. */
  proteinVisuals?: ProteinActorVisuals;
  /** Called for ←/→ while the stage has focus. */
  onNavigate?: (direction: -1 | 1) => void;
  className?: string;
}

/** Animated, interactive SVG view of one step. Consecutive steps morph instead of re-rendering. */
export function MechanismStage({ mechanism, stepIndex, ghosts, proteinVisuals, selectedActor = null, onSelectActor, onNavigate, className = '' }: MechanismStageProps) {
  useMolecularMotionStyles();
  const ref = useRef<HTMLDivElement>(null);
  const idPrefix = `mm${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [room, setRoom] = useState(Infinity);

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setRoom(Math.round(entry?.contentRect.width ?? Infinity)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const canvas = canvasFor(room);
  // Lanes reserved from every resolved snapshot, so bands stay where they are from step to step (ADR 0003 §4.2).
  const reservation = useMemo(() => mechanismReservation(mechanism), [mechanism]);
  const scene = useMemo(() => buildSvgScene(mechanism.at(stepIndex), { width: canvas.width, height: canvas.height, ghosts, proteinVisuals, reservation }), [mechanism, stepIndex, ghosts, proteinVisuals, reservation, canvas.width, canvas.height]);
  const markup = useMemo(() => renderSvg(scene, { idPrefix, selectedActor, groupIdenticalCopies: true }), [scene, idPrefix, selectedActor]);

  const figure = useRef<Figure | null>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    figure.current ??= createFigure(ref.current, idPrefix);
    figure.current.draw(scene, markup);
  }, [scene, markup, idPrefix]);
  useEffect(() => () => figure.current?.stop(), []);

  const toggle = (actor: string | null) => onSelectActor?.(actor && actor === selectedActor ? null : actor);
  const handleClick = (event: MouseEvent) => toggle(actorAt(event.target));
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      onNavigate?.(event.key === 'ArrowRight' ? 1 : -1);
      return;
    }
    if (event.key === 'Escape') { onSelectActor?.(null); return; }
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const actor = actorAt(event.target);
    if (actor) { event.preventDefault(); toggle(actor); }
  };

  return <div
    ref={ref}
    className={`mm-stage ${className}`.trim()}
    style={{ ['--mm-text-scale' as string]: textScaleFor(room) }}
    tabIndex={onNavigate ? 0 : undefined}
    aria-roledescription={onNavigate ? 'mechanism viewer' : undefined}
    aria-keyshortcuts={onNavigate ? 'ArrowLeft ArrowRight' : undefined}
    onClick={handleClick}
    onKeyDown={handleKeyDown}
  />;
}

export interface MechanismThumbnailProps {
  mechanism: CompiledMechanism;
  stepIndex: number;
  proteinVisuals?: ProteinActorVisuals;
}

/** Static, non-interactive miniature of a step. */
export function MechanismThumbnail({ mechanism, stepIndex, proteinVisuals }: MechanismThumbnailProps) {
  useMolecularMotionStyles();
  const idPrefix = `mmt${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const markup = useMemo(
    () => renderSvg(buildSvgScene(mechanism.at(stepIndex), { proteinVisuals, reservation: mechanismReservation(mechanism) }), { idPrefix, compact: true }),
    [mechanism, stepIndex, proteinVisuals, idPrefix],
  );
  return <div className="mm-thumbnail__art" aria-hidden="true" dangerouslySetInnerHTML={{ __html: markup }} />;
}
