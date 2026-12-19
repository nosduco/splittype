function Question() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6" />
      <circle cx="12" cy="17" r="0.6" fill="currentColor" />
    </svg>
  );
}

/** Opens the How it works page. Sits next to the cog and looks like it. */
export function HelpButton({ current, onOpen }: { current: boolean; onOpen(): void }) {
  return (
    <button
      type="button"
      aria-label="How it works"
      title="How it works"
      aria-current={current ? 'page' : undefined}
      className={`flex h-8 w-8 items-center justify-center rounded ${current ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}
      onClick={(e) => {
        e.currentTarget.blur();
        onOpen();
      }}
    >
      <Question />
    </button>
  );
}
