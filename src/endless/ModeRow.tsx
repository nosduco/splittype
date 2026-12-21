import type { TestMode } from '../settings/settings';
import { modeLabel, sameMode, TEST_MODES } from './timed';

/** endless, time 15 30 60, words 25 50 100. */
export function ModeRow({ mode, onChoose }: { mode: TestMode | null; onChoose(m: TestMode | null): void }) {
  // closer together where both rows of buttons would not fit on the line
  const cls = (on: boolean) => `rounded px-2 py-0.5 @max-[43.5rem]:px-1 ${on ? 'bg-zinc-800 text-amber-300' : 'text-zinc-500 hover:text-zinc-200'}`;
  // blur after a click, so Space and Enter while typing never press the button again
  const pick = (m: TestMode | null) => (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    onChoose(m);
  };
  return (
    <div className="flex items-center gap-6 text-sm @max-[43.5rem]:gap-2">
      <button type="button" aria-label="endless" aria-pressed={mode === null} className={cls(mode === null)} onClick={pick(null)}>
        endless
      </button>
      {(['time', 'words'] as const).map((kind) => (
        <span key={kind} className="flex items-center gap-1 @max-[43.5rem]:gap-0.5">
          <span className="mr-1 text-zinc-600">{kind}</span>
          {TEST_MODES.filter((m) => m.kind === kind).map((m) => (
            <button
              key={m.n}
              type="button"
              aria-label={modeLabel(m)}
              aria-pressed={sameMode(mode, m)}
              className={cls(sameMode(mode, m))}
              onClick={pick(m)}
            >
              {m.n}
            </button>
          ))}
        </span>
      ))}
    </div>
  );
}
