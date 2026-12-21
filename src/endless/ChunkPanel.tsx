import type { ChunkRow } from '../db/repo';
import { Sparkline } from '../stats/charts';
import type { ChunkStats } from '../stats/wpm';
import { LABEL_TEXT, type Label } from '../typing/types';

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** Technique error counts of a chunk or a test. */
export function LabelCounts({ s }: { s: Pick<ChunkStats, 'labels' | 'drift' | 'sameHandShift'> }) {
  const entries = (Object.entries(s.labels) as [Label, number][]).filter(([l]) => l !== 'cascade');
  const flags: [string, number][] = [
    ['hand drift', s.drift],
    ['same-hand Shift', s.sameHandShift],
  ];
  const all = [...entries.map(([l, n]) => [LABEL_TEXT[l], n] as [string, number]), ...flags].filter(([, n]) => n > 0);
  if (!all.length) return <div className="text-xs text-zinc-500">no technique errors</div>;
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-zinc-400">
      {all.map(([name, n]) => (
        <span key={name}>
          {name} <span className="text-zinc-200">{n}</span>
        </span>
      ))}
    </div>
  );
}

export function ChunkPanel({
  current,
  progress,
  chunks,
}: {
  current: ChunkStats | null;
  progress: { words: number; of: number };
  chunks: ChunkRow[];
}) {
  const trend = chunks.filter((c) => !c.partial).map((c) => c.netWpm).reverse();
  return (
    <aside className="w-80 shrink-0 space-y-4 text-sm max-lg:w-full">
      <section className="rounded-lg border border-zinc-800 p-3">
        <div className="flex justify-between text-zinc-400">
          <span>This chunk</span>
          <span>
            {progress.words} / {progress.of} words
          </span>
        </div>
        {current && current.words > 0 ? (
          <div className="mt-2 space-y-1">
            <div className="text-2xl text-zinc-100">
              {current.netWpm.toFixed(0)} <span className="text-sm text-zinc-500">wpm</span>{' '}
              <span className="text-base text-zinc-300">{pct(current.accuracy)}</span>
            </div>
            <LabelCounts s={current} />
          </div>
        ) : (
          <div className="mt-2 text-zinc-500">start typing</div>
        )}
      </section>
      {trend.length > 1 && (
        <div className="text-amber-300/80">
          <Sparkline values={trend} width={300} />
        </div>
      )}
      <ol className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
        {chunks.map((c) => (
          <li key={c.id ?? c.endedAt} data-testid="chunk-row" className="rounded-md bg-zinc-900/60 px-3 py-2">
            <div className="flex justify-between">
              <span className="text-zinc-100">
                {c.netWpm.toFixed(0)} wpm <span className="text-zinc-400">{pct(c.accuracy)}</span>
              </span>
              <span className="text-xs text-zinc-500">
                {c.words} words{c.partial ? ', partial' : ''}
                {c.cold ? ', cold' : ''}
              </span>
            </div>
            <LabelCounts s={c} />
          </li>
        ))}
      </ol>
    </aside>
  );
}
