import { useEffect, useMemo, useState } from 'react';
import { useKeymap } from '../app/KeymapContext';
import { FrameSlot, PracticeFrame } from '../app/PracticeFrame';
import { BoardView } from '../board/BoardView';
import type { ChunkRow, DayRow, Repo, StrokeRow } from '../db/repo';
import { localDate } from '../app/days';
import { PracticeCalendar } from './PracticeCalendar';
import { WordsSpace } from '../typing/TextView';
import { LABEL_TEXT, type Label } from '../typing/types';
import { confusionPairs, fingerTable, keyHeat, labelsByDay, wpmByDay, type DayCounts } from './aggregate';
import { Bars, LineChart } from './charts';
import type { KeyStat } from './keystats';

export const HONESTY_LINE = 'Inferred from which key landed. The app cannot see your fingers.';

const TOP_PAIRS = 10;

const COUNT_COLORS: [keyof DayCounts, string, string][] = [
  ['wrong-hand', LABEL_TEXT['wrong-hand'], '#f43f5e'],
  ['reach-miss', LABEL_TEXT['reach-miss'], '#fb923c'],
  ['wrong-finger', LABEL_TEXT['wrong-finger'], '#facc15'],
  ['stray', LABEL_TEXT.stray, '#a3a3a3'],
  ['rollover', LABEL_TEXT.rollover, '#60a5fa'],
  ['wrong-key', LABEL_TEXT['wrong-key'], '#71717a'],
  ['transposition', LABEL_TEXT.transposition, '#a78bfa'],
  ['extra', LABEL_TEXT.extra, '#e879f9'],
  ['skipped', LABEL_TEXT.skipped, '#2dd4bf'],
  ['cascade', LABEL_TEXT.cascade, '#52525b'],
  ['drift', 'hand drift', '#f97316'],
  ['sameHandShift', 'same-hand Shift', '#22d3ee'],
];

interface Data {
  strokes: StrokeRow[];
  chunks: ChunkRow[];
  keyStats: Map<string, KeyStat>;
  days: DayRow[];
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

function Heading({ children }: { children: React.ReactNode }) {
  return <h2 className="text-sm uppercase tracking-wide text-zinc-500">{children}</h2>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <Heading>{title}</Heading>
      {children}
    </section>
  );
}

export function StatsScreen({ repo, targetMin = 20 }: { repo: Repo; targetMin?: number }) {
  const { board } = useKeymap();
  const [data, setData] = useState<Data | null>(null);
  const [heat, setHeat] = useState<'errors' | 'speed'>('errors');

  useEffect(() => {
    let live = true;
    void (async () => {
      await repo.strokeWriter.flush();
      const [strokes, chunks, keyStats, days] = await Promise.all([repo.listStrokes(), repo.listChunks(), repo.loadKeyStats(), repo.listDays()]);
      if (live) setData({ strokes, chunks, keyStats, days });
    })();
    return () => {
      live = false;
    };
  }, [repo]);

  const derived = useMemo(() => {
    if (!data) return null;
    return {
      heatmap: keyHeat(data.keyStats, board, heat),
      fingers: fingerTable(data.strokes, board),
      pairs: confusionPairs(data.strokes, TOP_PAIRS),
      labels: labelsByDay(data.strokes),
      wpm: wpmByDay(data.chunks),
      days: data.days,
    };
  }, [data, board, heat]);

  return (
    // the practice frame, so the board stays put between Lessons, Typing and Stats
    <PracticeFrame>
      <FrameSlot area="top">
        <p className="text-sm text-zinc-400">{HONESTY_LINE}</p>
      </FrameSlot>
      <FrameSlot area="message">
        <div className="self-end">
          <Heading>Days practiced</Heading>
        </div>
      </FrameSlot>
      <FrameSlot area="main">
        {/* the board is drawn at once; the rest waits for the stats, and a loading line would only flash */}
        <div>
          <WordsSpace>{derived && <PracticeCalendar days={derived.days} targetMin={targetMin} today={localDate(Date.now())} />}</WordsSpace>
          {/* as tall as the gap between the words and the board */}
          <div className="flex h-10 items-center gap-4">
            <Heading>Per key</Heading>
            <div className="flex gap-2 text-xs">
              {(['errors', 'speed'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={(e) => {
                    setHeat(m);
                    e.currentTarget.blur();
                  }}
                  className={`rounded px-2 py-0.5 ${heat === m ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'}`}
                >
                  {m === 'errors' ? 'Error rate' : 'Slowness'}
                </button>
              ))}
            </div>
          </div>
          <BoardView board={board} next={null} statuses={new Map()} hesitating={false} visible heatmap={derived?.heatmap ?? null} />
        </div>
        {derived && (
          <>
            <Section title="Error labels by day">
              <Bars
                labels={derived.labels.map((d) => d.date)}
                stacks={COUNT_COLORS.map(([k, label, color]) => ({ label, color, values: derived.labels.map((d) => d.counts[k] ?? 0) }))}
              />
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500">
                {COUNT_COLORS.map(([k, label, color]) => (
                  <span key={k as Label} className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-sm" style={{ background: color }} />
                    {label}
                  </span>
                ))}
              </div>
            </Section>

            <Section title="Endless net WPM by day">
              <LineChart
                labels={derived.wpm.map((d) => d.date)}
                series={[
                  { label: 'net WPM', color: '#fbbf24', values: derived.wpm.map((d) => d.netWpm) },
                  { label: 'first chunk of the day', color: '#60a5fa', dashed: true, values: derived.wpm.map((d) => d.coldNetWpm) },
                ]}
              />
              <div className="flex gap-4 text-xs text-zinc-500">
                <span className="text-amber-400">net WPM</span>
                <span className="text-blue-400">first chunk of the day (cold)</span>
              </div>
            </Section>
          </>
        )}
      </FrameSlot>
      <FrameSlot area="panel">
        {derived && (
          <div className="grid gap-10 sm:max-lg:grid-cols-2">
            <Section title="Per finger">
              <table className="text-sm">
                <thead className="text-left text-xs text-zinc-500">
                  <tr>
                    <th className="pr-6 font-normal">Finger</th>
                    <th className="pr-6 font-normal">Attempts</th>
                    <th className="pr-6 font-normal">Accuracy</th>
                    <th className="font-normal">WPM</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {derived.fingers.map((f) => (
                    <tr key={`${f.hand}${f.finger}`} className={f.attempts ? 'text-zinc-200' : 'text-zinc-600'}>
                      <td className="pr-6 font-sans">
                        {f.hand === 'L' ? 'Left' : 'Right'} {f.finger}
                      </td>
                      <td className="pr-6">{f.attempts}</td>
                      <td className="pr-6">{f.attempts ? pct(f.accuracy) : '-'}</td>
                      <td>{f.wpm === null ? '-' : Math.round(f.wpm)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>

            <Section title="Confusion pairs">
              {derived.pairs.length === 0 ? (
                <div className="text-sm text-zinc-600">No technique errors recorded yet.</div>
              ) : (
                <ol className="space-y-1 font-mono text-sm">
                  {derived.pairs.map((p) => (
                    <li key={`${p.expected}${p.typed}`} className="flex gap-4">
                      <span className="w-24 text-zinc-300">
                        {p.expected} <span className="text-zinc-600">got</span> {p.typed}
                      </span>
                      <span className="text-zinc-500">{p.count}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Section>
          </div>
        )}
      </FrameSlot>
    </PracticeFrame>
  );
}
