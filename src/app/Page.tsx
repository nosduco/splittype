import type { ReactNode } from 'react';

/** A section's title, the same on every screen. */
export function Heading({ children }: { children: ReactNode }) {
  return <h2 className="text-sm uppercase tracking-wide text-zinc-500">{children}</h2>;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <Heading>{title}</Heading>
      {children}
    </section>
  );
}

/** One column under a title, for the screens without a board: Settings and How it works. */
export function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className="mx-auto max-w-2xl space-y-8 text-sm text-zinc-300 motion-safe:animate-fade-in">
      <h1 className="text-lg text-zinc-100">{title}</h1>
      {children}
    </article>
  );
}
