import type { TestRow } from '../db/repo';
import { bestFor, contentLabel, modeLabel, sameContent, TEST_MODES } from './timed';

export const NO_BESTS = (pct: number) => `No bests yet. A test at ${pct}% accuracy or better sets one.`;

const pct1 = (x: number) => `${(x * 100).toFixed(1)}%`;
const labelOf = (t: TestRow) => modeLabel({ kind: t.mode, n: t.n }) + contentLabel(t.content);

/** Beside a test: the best of each mode tried, then the last 10 tests. */
export function TimedPanel({ tests, minAccuracy }: { tests: TestRow[]; minAccuracy: number }) {
  // one row per mode and content tried: punctuation and plain runs are not compared
  const bests = TEST_MODES.flatMap((m) => {
    const contents = tests
      .filter((t) => t.mode === m.kind && t.n === m.n)
      .map((t) => t.content)
      .filter((c, i, all) => all.findIndex((o) => sameContent(o, c)) === i)
      .sort((a, b) => contentLabel(a).localeCompare(contentLabel(b)));
    return contents.flatMap((c) => {
      const b = bestFor(tests, m, minAccuracy, c);
      return b ? [{ label: modeLabel(m) + contentLabel(c), row: b }] : [];
    });
  });
  return (
    <aside className="w-80 shrink-0 space-y-4 text-sm max-lg:w-full">
      <section className="space-y-1 rounded-lg border border-zinc-800 p-3">
        <h3 className="text-zinc-400">Bests</h3>
        {bests.length ? (
          bests.map(({ label, row }) => (
            <div key={label} data-testid="best-row" className="flex justify-between">
              <span className="text-zinc-400">{label}</span>
              <span className="text-zinc-100">
                {row.netWpm.toFixed(0)} wpm <span className="text-zinc-400">{pct1(row.accuracy)}</span>
              </span>
            </div>
          ))
        ) : (
          <div className="text-zinc-500">{NO_BESTS(Math.round(minAccuracy * 100))}</div>
        )}
      </section>
      {tests.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-zinc-400">Recent</h3>
          <ol className="space-y-2">
            {tests.slice(0, 10).map((t, i) => (
              <li key={t.id ?? `${t.endedAt}-${i}`} data-testid="recent-row" className="flex justify-between rounded-md bg-zinc-900/60 px-3 py-2">
                <span className="text-zinc-100">
                  {t.netWpm.toFixed(0)} wpm <span className="text-zinc-400">{pct1(t.accuracy)}</span>
                </span>
                <span className="text-xs text-zinc-500">{labelOf(t)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </aside>
  );
}
