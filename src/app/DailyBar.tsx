/** Header: today's practice minutes against the daily target. The calendar of days is on the Stats tab. */
export function DailyBar({
  days,
  targetMin,
  today,
}: {
  days: { date: string; activeMs: number }[];
  targetMin: number;
  today: string;
}) {
  const todayMin = Math.floor((days.find((d) => d.date === today)?.activeMs ?? 0) / 60000);
  const done = todayMin >= targetMin;
  return (
    <div className="flex items-center gap-3 text-xs max-[27rem]:hidden" title="Minutes practiced today against your daily target. Days practiced are on the Stats tab.">
      <span className={`max-lg:whitespace-nowrap ${done ? 'text-emerald-300' : 'text-zinc-300'}`}>
        Today {todayMin} / {targetMin} min
      </span>
      <div
        role="progressbar"
        aria-label="today's practice"
        aria-valuemin={0}
        aria-valuemax={targetMin}
        aria-valuenow={Math.min(todayMin, targetMin)}
        className="h-1 w-20 overflow-hidden rounded bg-zinc-800 max-sm:hidden"
      >
        <div className={`h-full ${done ? 'bg-emerald-400' : 'bg-emerald-700'}`} style={{ width: `${Math.min(100, (todayMin / targetMin) * 100)}%` }} />
      </div>
      {done && <span className="text-emerald-400/80 max-lg:hidden">Daily target reached. Stopping here helps it stick.</span>}
    </div>
  );
}
