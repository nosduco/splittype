import { localDate } from '../app/days';

const WEEKS = 8;
const DAY_MS = 86400000;

type Level = 'none' | 'some' | 'target';
const LEVEL_CLASS: Record<Level, string> = { none: 'bg-zinc-800', some: 'bg-emerald-900', target: 'bg-emerald-500' };

/** The last 8 weeks, one square per day, a column per week, today last. */
export function PracticeCalendar({
  days,
  targetMin,
  today,
}: {
  days: { date: string; activeMs: number }[];
  targetMin: number;
  today: string;
}) {
  const byDate = new Map(days.map((d) => [d.date, d.activeMs]));
  const [y, m, d] = today.split('-').map(Number);
  const todayNoon = new Date(y, m - 1, d, 12).getTime();
  const cells = Array.from({ length: WEEKS * 7 }, (_, i) => localDate(todayNoon - (WEEKS * 7 - 1 - i) * DAY_MS));
  const legend: [Level, string][] = [
    ['none', 'No practice'],
    ['some', 'Practiced'],
    ['target', `Reached ${targetMin} min`],
  ];
  return (
    <div className="flex items-end gap-6">
      <div className="grid w-fit grid-flow-col grid-rows-7 gap-1" aria-label="practiced days">
        {cells.map((date) => {
          const ms = byDate.get(date) ?? 0;
          const level: Level = ms <= 0 ? 'none' : ms >= targetMin * 60000 ? 'target' : 'some';
          return (
            <div
              key={date}
              title={`${date}: ${Math.floor(ms / 60000)} min`}
              data-day={date}
              data-level={level}
              className={`h-3 w-3 rounded-sm ${LEVEL_CLASS[level]}`}
            />
          );
        })}
      </div>
      <div className="flex flex-col gap-1 text-xs text-zinc-500">
        {legend.map(([level, text]) => (
          <span key={level} className="flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded-sm ${LEVEL_CLASS[level]}`} />
            {text}
          </span>
        ))}
        <span>Each column is a week, today is the last square.</span>
      </div>
    </div>
  );
}
