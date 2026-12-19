import type { EndlessOptions } from '../content/endlessgen';
import type { StrokeRow } from '../db/repo';
import type { StrokeResult } from '../typing/engine';

export type SourceFactory = (opts: EndlessOptions) => { next(n: number): string[] };

export function toRow(r: StrokeResult, target: string, mode: 'free' | 'stop', sessionId: string): StrokeRow {
  return {
    t: r.stroke.t,
    mode,
    sessionId,
    target,
    pos: r.pos,
    expected: r.expected,
    typed: r.stroke.ch,
    kind: r.stroke.kind,
    code: r.stroke.code,
    shiftSide: r.stroke.shiftSide,
    latencyMs: r.latencyMs,
    correct: r.correct,
    label: r.label,
    sameHandShift: r.sameHandShift,
    drift: r.drift,
  };
}
