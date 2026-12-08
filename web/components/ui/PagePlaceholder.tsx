import type { ReactNode } from 'react';

interface PagePlaceholderProps {
  title: string;
  viewId: string;
  legacySource: string;
  description: string;
  children?: ReactNode;
}

export function PagePlaceholder({
  title,
  viewId,
  legacySource,
  description,
  children,
}: PagePlaceholderProps) {
  return (
    <section id={viewId} className="space-y-4 font-sans">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-apc-blue dark:text-white">{title}</h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{description}</p>
          </div>
          <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            Legacy: {legacySource}
          </span>
        </div>
        {children && <div className="mt-4">{children}</div>}
      </div>
    </section>
  );
}
