import type { EndlessOptions } from '../content/endlessgen';
import { CONTENT_KEYS } from './timed';

/** caps, punctuation, numbers, code: what the Endless text and tests are made of. Lit when on. */
export function ContentRow({ value, onToggle }: { value: EndlessOptions; onToggle(k: keyof EndlessOptions): void }) {
  return (
    <div className="flex items-center gap-1 text-sm">
      {CONTENT_KEYS.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          aria-label={label}
          aria-pressed={value[key]}
          className={`rounded px-2 py-0.5 @max-[43.5rem]:px-1 ${value[key] ? 'bg-zinc-800 text-amber-300' : 'text-zinc-400 hover:text-zinc-200'}`}
          onClick={(e) => {
            // blur, so Space and Enter while typing never press it again
            e.currentTarget.blur();
            onToggle(key);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
