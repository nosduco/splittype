import { useState, type ReactNode } from 'react';
import { localDate } from '../app/days';
import { useKeymap } from '../app/KeymapContext';
import { LAYOUT_NOT_US } from '../app/SettingsCog';
import type { BoardProfile } from '../board/profile';
import type { EndlessOptions } from '../content/endlessgen';
import type { Repo } from '../db/repo';
import type { Settings } from './settings';

export function browserDownload(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid grid-cols-[16rem_1fr] items-center gap-4 py-2">
      <span>
        <span className="text-zinc-200">{label}</span>
        {hint && <span className="block text-xs text-zinc-500">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

/** A number input that commits only valid values; `scale` converts between shown and stored units. */
function NumberField({
  label,
  hint,
  value,
  min,
  max,
  step = 1,
  scale = 1,
  onCommit,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  scale?: number;
  onCommit(v: number): void;
}) {
  const round = (x: number) => Math.round(x * 1e6) / 1e6;
  const shown = () => String(round(value / scale));
  const [text, setText] = useState(shown);
  return (
    <Row label={label} hint={hint}>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={text}
        aria-label={label}
        className="w-28 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-zinc-100"
        onChange={(e) => {
          setText(e.target.value);
          const v = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(v) && v >= min && v <= max) onCommit(round(v * scale));
        }}
        onBlur={() => setText(shown())}
      />
    </Row>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <Row label={label} hint={hint}>
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-amber-400"
      />
    </Row>
  );
}

const ENDLESS_LABELS: Record<keyof EndlessOptions, string> = {
  capitals: 'Capitals',
  punctuation: 'Punctuation',
  numbers: 'Numbers',
  code: 'Code snippets',
};

const SOURCE_TEXT: Record<BoardProfile['source'], string> = {
  manual: 'Set up by hand',
  vial: 'Vial',
  lotus: 'Vial',
  via: 'VIA',
};

export function SettingsScreen({
  repo,
  settings,
  onChange,
  download = browserDownload,
  onSetUpAgain,
}: {
  repo: Repo;
  settings: Settings;
  onChange(s: Settings): void;
  download?: (filename: string, text: string) => void;
  onSetUpAgain(): void;
}) {
  const { profile, hidAvailable, connect, error } = useKeymap();
  const [connecting, setConnecting] = useState(false);
  const [s, setS] = useState(settings);
  const [exporting, setExporting] = useState(false);

  const update = (patch: Partial<Settings>) => {
    const next = { ...s, ...patch };
    setS(next);
    onChange(next);
    void repo.saveSettings(next);
  };

  async function exportData() {
    setExporting(true);
    try {
      const data = await repo.exportAll();
      download(`splittype-export-${localDate(Date.now())}.json`, JSON.stringify(data, null, 2));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <section>
        <h2 className="mb-2 text-sm uppercase tracking-wide text-zinc-500">Board</h2>
        {profile && (
          <div className="space-y-2 py-2">
            <div className="flex items-center gap-3">
              <span className="text-zinc-200">Board: {profile.name}</span>
              <span className="text-xs text-zinc-500">{SOURCE_TEXT[profile.source]}</span>
            </div>
            {error && <p className="text-sm text-rose-400">{error}</p>}
            {!profile.layoutTrusted && <p className="text-sm text-amber-300">{LAYOUT_NOT_US}</p>}
            {profile.source === 'manual' && (
              <p className="text-xs text-zinc-500">Changed your keymap? Set up again so the coaching matches.</p>
            )}
            <div className="flex gap-3">
              <button
                type="button"
                className="rounded border border-zinc-700 px-3 py-1 text-sm text-zinc-200 hover:border-zinc-500"
                onClick={onSetUpAgain}
              >
                Set up again
              </button>
              {hidAvailable && (
                <button
                  type="button"
                  disabled={connecting}
                  className="rounded border border-zinc-700 px-3 py-1 text-sm text-zinc-200 hover:border-zinc-500 disabled:opacity-50"
                  onClick={() => {
                    setConnecting(true);
                    void connect().finally(() => setConnecting(false));
                  }}
                >
                  {connecting ? 'Reading board' : 'Connect board'}
                </button>
              )}
            </div>
          </div>
        )}
        <Toggle label="Show the board" hint="Turn off to practice without looking" checked={s.boardVisible} onChange={(v) => update({ boardVisible: v })} />
        <Row label="Heatmap overlay">
          <select
            aria-label="Heatmap overlay"
            value={s.heatmap}
            onChange={(e) => update({ heatmap: e.target.value as Settings['heatmap'] })}
            className="w-40 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-zinc-100"
          >
            <option value="off">Off</option>
            <option value="errors">Error rate</option>
            <option value="speed">Speed</option>
          </select>
        </Row>
      </section>

      <section>
        <h2 className="mb-2 text-sm uppercase tracking-wide text-zinc-500">Targets</h2>
        <NumberField label="Target speed (WPM)" hint="A key graduates at this speed" value={s.targetWpm} min={5} max={200} onCommit={(v) => update({ targetWpm: v })} />
        <NumberField
          label="Target accuracy (%)"
          hint="Checked before speed"
          value={s.targetAccuracy}
          min={50}
          max={100}
          scale={0.01}
          onCommit={(v) => update({ targetAccuracy: v })}
        />
        <NumberField label="Daily target (minutes)" value={s.dailyTargetMin} min={1} max={240} onCommit={(v) => update({ dailyTargetMin: v })} />
        <Toggle
          label="Fatigue warning"
          hint="Suggests stopping when errors climb well above your best this session"
          checked={s.fatigueWarning}
          onChange={(v) => update({ fatigueWarning: v })}
        />
      </section>

      <section>
        <h2 className="mb-2 text-sm uppercase tracking-wide text-zinc-500">Timing</h2>
        <NumberField label="Chunk size (words)" hint="Endless stats close every N words" value={s.chunkWords} min={10} max={1000} onCommit={(v) => update({ chunkWords: v })} />
        <NumberField
          label="Idle threshold (seconds)"
          hint="Longer pauses do not count as typing time"
          value={s.idleMs}
          min={1}
          max={60}
          step={0.5}
          scale={1000}
          onCommit={(v) => update({ idleMs: v })}
        />
        <NumberField
          label="Hint delay (seconds)"
          hint="A graduated key lights up after this long without a stroke"
          value={s.hintDelayMs}
          min={0}
          max={10}
          step={0.1}
          scale={1000}
          onCommit={(v) => update({ hintDelayMs: v })}
        />
      </section>

      <section>
        <h2 className="mb-2 text-sm uppercase tracking-wide text-zinc-500">Lessons</h2>
        <Toggle
          label="Retype the word after a mistake"
          hint="Resets your rhythm and practices the whole word cleanly"
          checked={s.restartWordOnError}
          onChange={(v) => update({ restartWordOnError: v })}
        />
      </section>

      <section>
        <h2 className="mb-2 text-sm uppercase tracking-wide text-zinc-500">Endless content</h2>
        {(Object.keys(ENDLESS_LABELS) as (keyof EndlessOptions)[]).map((k) => (
          <Toggle key={k} label={ENDLESS_LABELS[k]} checked={s.endless[k]} onChange={(v) => update({ endless: { ...s.endless, [k]: v } })} />
        ))}
      </section>

      <section>
        <h2 className="mb-2 text-sm uppercase tracking-wide text-zinc-500">Data</h2>
        <button
          type="button"
          disabled={exporting}
          onClick={(e) => {
            e.currentTarget.blur();
            void exportData();
          }}
          className="rounded border border-zinc-700 px-3 py-1 text-sm text-zinc-200 hover:border-zinc-500 disabled:opacity-50"
        >
          Export data
        </button>
      </section>
    </div>
  );
}
