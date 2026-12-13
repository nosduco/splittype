import { localDate } from './days';

const WEEKS = 8;
const DAY_MS = 86400000;

export function DailyBar({
  days,
  targetMin,
  today,
}: {
  days: { date: string; activeMs: number }[];
  targetMin: number;
  today: string;
}) {
  const byDate = new Map(days.map((d) => [d.date, d.activeMs]));
  const todayMin = Math.floor((byDate.get(today) ?? 0) / 60000);
  const done = todayMin >= targetMin;
  const [y, m, d] = today.split('-').map(Number);
  const todayNoon = new Date(y, m - 1, d, 12).getTime();
  const cells = Array.from({ length: WEEKS * 7 }, (_, i) => localDate(todayNoon - (WEEKS * 7 - 1 - i) * DAY_MS));

  return (
    <div className="flex items-center gap-4 text-xs">
      <div className="grid grid-flow-col grid-rows-7 gap-[2px]" aria-label="practiced days">
        {cells.map((date) => {
          const ms = byDate.get(date) ?? 0;
          const level = ms <= 0 ? 'bg-zinc-900' : ms >= targetMin * 60000 ? 'bg-emerald-500' : 'bg-emerald-900';
          return <div key={date} title={date} data-day={date} className={`h-1.5 w-1.5 rounded-[1px] ${level}`} />;
        })}
      </div>
      <div>
        <div className={done ? 'text-emerald-300' : 'text-zinc-300'}>
          {todayMin} / {targetMin} min
        </div>
        {done && <div className="text-emerald-400/80">Daily target reached. Stopping here helps it stick.</div>}
      </div>
    </div>
  );
}
