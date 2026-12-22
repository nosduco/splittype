import { useRef, useState, type ReactNode } from 'react';
import { localDate } from '../app/days';
import { useKeymap } from '../app/KeymapContext';
import { Page, Section } from '../app/Page';
import { LAYOUT_FIX, LAYOUT_NOT_US } from '../app/SettingsCog';
import type { BoardProfile } from '../board/profile';
import type { Repo } from '../db/repo';
import { parseExport, type ExportData } from '../db/importData';
import type { Settings } from './settings';

export function browserDownload(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

// the rows' own padding would add to the space under the title and after the section
const rows = '-my-2';

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid grid-cols-[16rem_1fr] items-center gap-4 py-2 max-sm:grid-cols-[minmax(0,1fr)_auto]">
      <span>
        <span className="text-zinc-200">{label}</span>
        {hint && <span className="block text-xs text-dim">{hint}</span>}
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


export const SOURCE_TEXT: Record<BoardProfile['source'], string> = {
  manual: 'Set up by hand',
  vial: 'Vial',
  lotus: 'Vial',
  via: 'VIA',
};

export const IMPORT_BAD = 'That file is not a splittype export.';
export const IMPORT_CONFIRM =
  'Replace all data in this browser with this file? The board, settings and practice history here will be replaced. Export first to keep them.';
export const IMPORT_FAILED = 'Import failed: nothing was changed.';
export const EXPORT_FAILED = 'Export failed: no file was saved.';
export const IMPORT_DONE = "Imported: this browser now has the file's board, settings and history.";

export function SettingsScreen({
  repo,
  settings,
  onChange,
  download = browserDownload,
  onSetUpAgain,
  onImported = () => {},
  imported = false,
}: {
  repo: Repo;
  settings: Settings;
  onChange(s: Settings): void;
  download?: (filename: string, text: string) => void;
  onSetUpAgain(): void;
  /** After an import replaced everything: the app reloads on the new data. */
  onImported?(): void;
  /** Set right after an import reloaded the app, to say it worked. */
  imported?: boolean;
}) {
  const { profile, hidAvailable, connect, error } = useKeymap();
  const [connecting, setConnecting] = useState(false);
  const [s, setS] = useState(settings);
  const [exporting, setExporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ExportData | null>(null);
  const [dataNote, setDataNote] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const update = (patch: Partial<Settings>) => {
    const next = { ...s, ...patch };
    setS(next);
    onChange(next);
    void repo.saveSettings(next);
  };

  async function exportData() {
    setExporting(true);
    setDataNote(null);
    try {
      const data = await repo.exportAll();
      // one line: indenting every keystroke would make the file about twice the size
      download(`splittype-export-${localDate(Date.now())}.json`, JSON.stringify(data));
    } catch {
      setDataNote(EXPORT_FAILED);
    } finally {
      setExporting(false);
    }
  }

  async function readImport(file: File | undefined) {
    if (!file) return;
    const data = parseExport(await file.text());
    setPending(data);
    setDataNote(data ? null : IMPORT_BAD);
  }

  async function replaceAll() {
    if (!pending) return;
    setImporting(true);
    try {
      await repo.importAll(pending);
      setPending(null);
      onImported();
    } catch {
      setDataNote(IMPORT_FAILED);
      setPending(null);
    } finally {
      setImporting(false);
    }
  }

  const button = 'rounded border border-zinc-700 px-3 py-1 text-sm text-zinc-200 hover:border-zinc-500 disabled:opacity-50';

  return (
    <Page title="Settings">
      <Section title="Board">
        <div className={rows}>
          {profile && (
            <div className="space-y-2 py-2">
              <div className="flex items-center gap-3">
                <span className="text-zinc-200">Board: {profile.name}</span>
                <span className="text-xs text-dim">{SOURCE_TEXT[profile.source]}</span>
              </div>
              {error && <p className="text-sm text-rose-400">{error}</p>}
              {!profile.layoutTrusted && (
                <p className="text-sm text-amber-300">
                  {LAYOUT_NOT_US} <span className="block">{LAYOUT_FIX}</span>
                </p>
              )}
              {profile.source === 'manual' && (
                <p className="text-xs text-dim">Changed your keymap? Set up again so the coaching matches.</p>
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
        </div>
      </Section>

      <Section title="Targets">
        <div className={rows}>
          <NumberField label="Target speed (WPM)" hint="A key is learned at this speed" value={s.targetWpm} min={5} max={200} onCommit={(v) => update({ targetWpm: v })} />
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
        </div>
      </Section>

      <Section title="Timing">
        <div className={rows}>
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
            hint="A learned key lights up after this long without a stroke"
            value={s.hintDelayMs}
            min={0}
            max={10}
            step={0.1}
            scale={1000}
            onCommit={(v) => update({ hintDelayMs: v })}
          />
        </div>
      </Section>

      <Section title="Lessons">
        <div className={rows}>
          <Toggle
            label="Retype the word after a mistake"
            hint="Resets your rhythm and practices the whole word cleanly"
            checked={s.restartWordOnError}
            onChange={(v) => update({ restartWordOnError: v })}
          />
          <Toggle
            label="Open every key after the home row"
            hint="For people who already touch type. Off, keys open two at a time"
            checked={s.openAllKeys}
            onChange={(v) => update({ openAllKeys: v })}
          />
        </div>
      </Section>

      <Section title="Data">
        <div className="flex gap-3">
          <button
            type="button"
            disabled={exporting}
            onClick={(e) => {
              e.currentTarget.blur();
              void exportData();
            }}
            className={button}
          >
            Export data
          </button>
          <button
            type="button"
            disabled={importing}
            onClick={(e) => {
              e.currentTarget.blur();
              fileRef.current?.click();
            }}
            className={button}
          >
            Import data
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            aria-label="Import file"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              // cleared, so picking the same file again still reads it
              e.target.value = '';
              void readImport(file);
            }}
          />
        </div>
        {imported && !dataNote && !pending && <p className="mt-3 text-sm text-emerald-300">{IMPORT_DONE}</p>}
        {dataNote && <p className="mt-3 text-sm text-rose-400">{dataNote}</p>}
        {pending && (
          <div className="mt-3 space-y-3 rounded border border-amber-900 bg-amber-950/40 p-3 text-sm text-amber-200">
            <p>{IMPORT_CONFIRM}</p>
            <div className="flex gap-3">
              <button
                type="button"
                disabled={importing}
                className="rounded bg-amber-400 px-3 py-1 font-medium text-zinc-950 hover:bg-amber-300 disabled:opacity-50"
                onClick={() => void replaceAll()}
              >
                Replace
              </button>
              <button type="button" className={button} onClick={() => setPending(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </Section>
    </Page>
  );
}
