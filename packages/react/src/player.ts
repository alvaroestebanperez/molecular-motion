import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { compileMechanism, type CompiledMechanism, type MechanismDefinition, type MechanismSnapshot } from '@molecular-motion/core';
import { firstAppearances, STEP_DURATION, stepIndexOf, stepTime, upcomingActors } from '@molecular-motion/svg/dom';

export interface MechanismPlayerOptions {
  initialStep?: number | string;
  /** Start playing immediately. */
  autoplay?: boolean;
  /** Restart from the first step after the last one. */
  loop?: boolean;
  /** Minimum time on each step while playing (ms); a step's own `duration` takes precedence. */
  stepDuration?: number;
  /** Called on entry and when the mechanism id, step id or step index changes. */
  onStepChange?: (snapshot: MechanismSnapshot) => void;
}

export interface MechanismPlayer {
  mechanism: CompiledMechanism;
  length: number;
  stepIndex: number;
  snapshot: MechanismSnapshot;
  /** Actors that appear in later steps, nearest first; renderers may show them out of focus. */
  upcoming: string[];
  playing: boolean;
  loop: boolean;
  goTo(step: number | string): void;
  next(): void;
  previous(): void;
  reset(): void;
  setPlaying(playing: boolean): void;
  setLoop(loop: boolean): void;
}

/** Playback state for a mechanism, independent of any markup. */
export function useMechanismPlayer(definition: MechanismDefinition, options: MechanismPlayerOptions = {}): MechanismPlayer {
  const { initialStep = 0, autoplay = false, stepDuration = STEP_DURATION, onStepChange } = options;
  const mechanism = useMemo(() => compileMechanism(definition), [definition]);
  const appearances = useMemo(() => firstAppearances(mechanism), [mechanism]);
  const resolve = useCallback((step: number | string) => stepIndexOf(mechanism, step), [mechanism]);

  const [stepIndex, setStepIndex] = useState(() => resolve(initialStep));
  const [playing, setPlaying] = useState(autoplay);
  const [loop, setLoop] = useState(options.loop ?? false);
  const safeIndex = Math.min(stepIndex, mechanism.length - 1);
  // Keep the stored position in sync when editing removes the current step.
  if (stepIndex > safeIndex) setStepIndex(safeIndex);
  const snapshot = mechanism.at(safeIndex);
  const upcoming = useMemo(() => upcomingActors(appearances, safeIndex), [appearances, safeIndex]);

  const goTo = useCallback((step: number | string) => setStepIndex(resolve(step)), [resolve]);
  const next = useCallback(() => setStepIndex(index => Math.min(mechanism.length - 1, index + 1)), [mechanism.length]);
  const previous = useCallback(() => setStepIndex(index => Math.max(0, index - 1)), []);
  const reset = useCallback(() => { setPlaying(false); setStepIndex(0); }, []);

  // A parent may recreate both the definition and the callback in response to a notification.
  const notified = useRef<{ mechanism: string; step: string; index: number } | null>(null);
  useEffect(() => {
    if (!onStepChange) { notified.current = null; return; }
    const id = snapshot.definition.mechanism.id;
    const last = notified.current;
    if (last?.mechanism === id && last.step === snapshot.step.id && last.index === snapshot.stepIndex) return;
    notified.current = { mechanism: id, step: snapshot.step.id, index: snapshot.stepIndex };
    onStepChange(snapshot);
  }, [snapshot, onStepChange]);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (safeIndex < mechanism.length - 1) setStepIndex(safeIndex + 1);
      else if (loop) setStepIndex(0);
      else setPlaying(false);
    }, stepTime(snapshot, stepDuration));
    return () => window.clearTimeout(timer);
  }, [playing, loop, safeIndex, snapshot, stepDuration, mechanism.length]);

  return { mechanism, length: mechanism.length, stepIndex: safeIndex, snapshot, upcoming, playing, loop, goTo, next, previous, reset, setPlaying, setLoop };
}
