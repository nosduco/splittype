import { ABOUT_PATH } from './pages';
import { PRIVACY_HASH } from './route';

// Octicons heart-fill-16 (MIT, github.com/primer/octicons)
function Heart() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor" role="img" aria-label="love" className="inline align-[-1.5px] text-red-500">
      <path d="M7.655 14.916v-.001h-.002l-.006-.003-.018-.01a22.066 22.066 0 0 1-3.744-2.584C2.045 10.731 0 8.35 0 5.5 0 2.836 2.086 1 4.25 1 5.797 1 7.153 1.802 8 3.02 8.847 1.802 10.203 1 11.75 1 13.914 1 16 2.836 16 5.5c0 2.85-2.044 5.231-3.886 6.818a22.094 22.094 0 0 1-3.433 2.414 7.152 7.152 0 0 1-.31.17l-.018.01-.008.004a.75.75 0 0 1-.69 0Z" />
    </svg>
  );
}

const link = 'rounded text-zinc-400 hover:text-zinc-200';
const newTab = { target: '_blank', rel: 'noopener noreferrer' };

// on a phone the line breaks in two, where a divider would hang at an end
const Divider = () => <span aria-hidden="true" className="h-3 w-px bg-zinc-700 max-sm:hidden" />;

/**
 * One quiet line in the middle of the bottom of the window, or at the end of a longer page. Without
 * `onPrivacy` (setup steps that hold keys already set, which leaving would lose) Privacy opens a new tab.
 */
export function Footer({ inert, onPrivacy }: { inert?: boolean; onPrivacy?(): void }) {
  return (
    <footer inert={inert} className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-8 pb-4 text-xs text-dim max-sm:px-4">
      <span>
        © 2026{' '}
        <a href="https://github.com/nosduco" {...newTab} onClick={(e) => e.currentTarget.blur()} className={link}>
          nosduco
        </a>
      </span>
      <Divider />
      <span className="max-sm:order-first max-sm:w-full max-sm:text-center">
        Made with <Heart /> on a split keyboard
      </span>
      <Divider />
      <a
        href={ABOUT_PATH + location.search + PRIVACY_HASH}
        {...(onPrivacy ? {} : newTab)}
        onClick={(e) => {
          e.currentTarget.blur();
          // a new tab or window still opens the address as usual
          if (!onPrivacy || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          onPrivacy();
        }}
        className={link}
      >
        Privacy
      </a>
    </footer>
  );
}
