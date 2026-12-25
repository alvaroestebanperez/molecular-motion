import type { CompiledMechanism, MechanismSnapshot } from '@molecular-motion/core';

/** First step index at which each actor is present and visible. */
export function firstAppearances(mechanism: CompiledMechanism): Map<string, number> {
  const first = new Map<string, number>();
  for (let index = 0; index < mechanism.length; index++) {
    for (const actor of Object.values(mechanism.at(index).actors)) {
      if (actor.present && actor.visible && !first.has(actor.id)) first.set(actor.id, index);
    }
  }
  return first;
}

export function upcomingActors(appearances: Map<string, number>, stepIndex: number, limit = 3): string[] {
  return [...appearances].filter(([, step]) => step > stepIndex).sort((a, b) => a[1] - b[1]).slice(0, limit).map(([id]) => id);
}

/** The index of a step given by id or index: the first step for an unknown id, the nearest one for an index out of range. */
export function stepIndexOf(mechanism: CompiledMechanism, step: number | string): number {
  const index = typeof step === 'string' ? mechanism.definition.steps.findIndex(item => item.id === step) : step;
  return Math.max(0, Math.min(mechanism.length - 1, index < 0 ? 0 : index));
}

/** Minimum time on each step while playing, in ms, unless the host asks for another. */
export const STEP_DURATION = 2600;

export const prefersReducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** How long playback stays on a step (ms). The step's own `duration` takes precedence; with reduced motion there is always time to read. */
export function stepTime(snapshot: MechanismSnapshot, stepDuration = STEP_DURATION): number {
  const time = snapshot.step.duration ?? Math.max(stepDuration, snapshot.duration + 1200);
  return prefersReducedMotion() ? Math.max(4000, time) : time;
}
