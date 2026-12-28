import type { CursorPosition } from './types';

export function cursorPositionAt(source: string, offset: number): CursorPosition {
  const clamped = Math.max(0, Math.min(offset, source.length));
  let line = 1;
  let lastBreak = -1;
  for (let i = 0; i < clamped; i++) {
    if (source.charCodeAt(i) === 10) {
      line += 1;
      lastBreak = i;
    }
  }
  return { line, column: clamped - lastBreak };
}

export function lineOffsets(source: string, line: number): { start: number; end: number } {
  const target = Math.max(1, line);
  let current = 1;
  let start = 0;
  for (let i = 0; i < source.length; i++) {
    if (current === target) {
      const nextNewline = source.indexOf('\n', i);
      return { start, end: nextNewline === -1 ? source.length : nextNewline };
    }
    if (source.charCodeAt(i) === 10) {
      current += 1;
      start = i + 1;
    }
  }
  return { start: source.length, end: source.length };
}

export function firstLineEnd(source: string, offset: number): number {
  const newline = source.indexOf('\n', offset);
  return newline === -1 ? source.length : newline;
}
