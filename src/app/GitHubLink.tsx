import { formatStars, REPO_URL, useStars } from './stars';

// Octicons mark-github-16 and star-fill-16 (MIT, github.com/primer/octicons)
function Mark() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
      <path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656" />
    </svg>
  );
}

function Star() {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
      <path d="M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Z" />
    </svg>
  );
}

/**
 * The repo on GitHub with its star count, last in the header and behind a divider, so it reads as a
 * link out and not as one of the app's own buttons. Hidden until a count is known.
 */
export function GitHubLink() {
  const count = useStars();
  if (count === null) return null;
  return (
    <>
      {/* first:hidden: nothing to divide when no other control is there */}
      <span aria-hidden="true" className="h-[18px] w-px shrink-0 bg-zinc-700 first:hidden" />
      <a
        href={REPO_URL}
        target="_blank"
        rel="noopener noreferrer"
        title="splittype on GitHub"
        aria-label={`splittype on GitHub, ${count} ${count === 1 ? 'star' : 'stars'}`}
        // like the other header controls: let go of focus, so a later Enter never reopens GitHub
        onClick={(e) => e.currentTarget.blur()}
        // the margin gives back the padding, so the star lines up with the page edge
        className="-mx-2 flex h-8 shrink-0 items-center gap-1 rounded px-2 text-sm text-zinc-400 hover:text-zinc-200"
      >
        <Mark />
        <span className="ml-0.5 tabular-nums">{formatStars(count)}</span>
        <Star />
      </a>
    </>
  );
}
