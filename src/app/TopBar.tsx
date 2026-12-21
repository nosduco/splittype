import type { ReactNode } from 'react';

/** The bar on every screen: the logo, then the tabs when there are any, then the controls at the right. */
export function TopBar({ inert, nav, children }: { inert?: boolean; nav?: ReactNode; children?: ReactNode }) {
  return (
    <header inert={inert} className="flex items-center gap-6 border-b border-zinc-900 px-8 py-3 max-[50rem]:flex-wrap max-[50rem]:gap-y-2 max-sm:px-4">
      {/* the lesson cursor under the first letter: the logo */}
      <span className="font-mono text-zinc-100">
        <span className="border-b-2 border-amber-400">s</span>plittype
      </span>
      {nav}
      {/* the fixed height keeps the bar as tall with no controls in it */}
      <div className="ml-auto flex h-8 items-center gap-6 max-[50rem]:gap-3">{children}</div>
    </header>
  );
}
