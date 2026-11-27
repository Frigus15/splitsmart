import { Clock } from 'lucide-react';
import { useI18n } from '../i18n.tsx';
import type { ActivityLogEntry } from '../../shared/types.ts';

export function ActivityLogPanel({ logs }: { logs: ActivityLogEntry[] }) {
  const { t } = useI18n();

  return (
    <section className="rounded-2xl border border-[#e7e5df] bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-2">
        <Clock className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          {t.auditLogTitle}
        </h2>
      </div>

      {logs.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400">
          {t.auditLogEmpty}
        </div>
      ) : (
        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
          {logs.map((entry) => (
            <div
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
            >
              <div>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {entry.actorName}
                </span>{' '}
                <span className="text-slate-600 dark:text-slate-300">
                  — {entry.detail}
                </span>
              </div>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {new Date(entry.createdAt).toLocaleString('en-IN', {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
