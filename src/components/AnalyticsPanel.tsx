import { useState } from 'react';
import { useI18n } from '../i18n.tsx';
import { formatRupees } from '../../shared/splitEngine.ts';
import type { GroupDetail } from '../../shared/types.ts';
import { CATEGORY_META } from '../../shared/types.ts';

export function AnalyticsPanel({ detail }: { detail: GroupDetail }) {
  const { t } = useI18n();
  const { members, ledger } = detail;
  const [hoveredMemberId, setHoveredMemberId] = useState<string | null>(null);

  const totalSpent = Math.max(1, ledger.totalSpentPaise);
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const maxPaidOrOwed = Math.max(
    1,
    ...ledger.balances.map((b) => Math.max(b.paidPaise, b.owedPaise))
  );
  const maxDaily = Math.max(1, ...ledger.dailyTotals.map((d) => d.amountPaise));

  // Circular layout for SVG cash-flow graph
  const radius = 104;
  const cx = 165;
  const cy = 148;
  const nodePositions = new Map<string, { x: number; y: number }>();
  members.forEach((m, idx) => {
    const angle = (idx / Math.max(1, members.length)) * Math.PI * 2 - Math.PI / 2;
    nodePositions.set(m.id, {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    });
  });

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Category Spend Breakdown */}
      <section className="min-w-0 rounded-2xl border border-[#e7e5df] bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          {t.spendingByCategory}
        </h3>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {t.expensesLogged(detail.expenses.length)}
        </p>

        {ledger.categoryTotals.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            {t.noExpensesYet}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {ledger.categoryTotals.map((c) => {
              const meta = CATEGORY_META[c.category] ?? CATEGORY_META.other;
              const pct = Math.round((c.amountPaise / totalSpent) * 100);
              return (
                <div key={c.category}>
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {t.categories[c.category]}
                      </span>
                      <span className="text-slate-400">({c.count})</span>
                    </div>
                    <div className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                      {formatRupees(c.amountPaise)}{' '}
                      <span className="font-normal text-slate-400">({pct}%)</span>
                    </div>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.max(3, pct)}%`,
                        backgroundColor: meta.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Interactive SVG Debt Graph */}
      <section className="min-w-0 rounded-2xl border border-[#e7e5df] bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t.cashFlowGraph}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t.hoverNodeHint}
            </p>
          </div>
          {ledger.transfersSaved > 0 && (
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              {t.savedPayments(ledger.transfersSaved, ledger.rawTransfers.length)}
            </span>
          )}
        </div>

        <div className="mt-3 flex justify-center">
          <svg
            viewBox="0 0 330 296"
            className="h-56 w-full max-w-[330px] sm:h-64 sm:max-w-[350px]"
            role="img"
            aria-label="Debt flow graph"
          >
            <defs>
              <marker
                id="ss-arrow"
                markerWidth="8"
                markerHeight="6"
                refX="7"
                refY="3"
                orient="auto"
              >
                <polygon points="0 0, 8 3, 0 6" fill="#0d6e5c" />
              </marker>
              <marker
                id="ss-arrow-dim"
                markerWidth="8"
                markerHeight="6"
                refX="7"
                refY="3"
                orient="auto"
              >
                <polygon points="0 0, 8 3, 0 6" fill="#cbd5e1" />
              </marker>
            </defs>

            {ledger.simplifiedTransfers.map((tr, idx) => {
              const p1 = nodePositions.get(tr.fromMemberId);
              const p2 = nodePositions.get(tr.toMemberId);
              if (!p1 || !p2) return null;

              const highlighted =
                !hoveredMemberId ||
                tr.fromMemberId === hoveredMemberId ||
                tr.toMemberId === hoveredMemberId;

              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const len = Math.hypot(dx, dy) || 1;
              const offset = 24;
              const x1 = p1.x + (dx / len) * offset;
              const y1 = p1.y + (dy / len) * offset;
              const x2 = p2.x - (dx / len) * (offset + 4);
              const y2 = p2.y - (dy / len) * (offset + 4);
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2;

              return (
                <g
                  key={`${tr.fromMemberId}-${tr.toMemberId}-${idx}`}
                  opacity={highlighted ? 1 : 0.2}
                >
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={highlighted ? '#0d6e5c' : '#cbd5e1'}
                    strokeWidth={highlighted ? 2.4 : 1.5}
                    strokeDasharray="4 2"
                    markerEnd={highlighted ? 'url(#ss-arrow)' : 'url(#ss-arrow-dim)'}
                  />
                  <rect
                    x={mx - 30}
                    y={my - 10}
                    width="60"
                    height="20"
                    rx="10"
                    fill="#ffffff"
                    stroke={highlighted ? '#10b981' : '#cbd5e1'}
                  />
                  <text
                    x={mx}
                    y={my + 3.5}
                    textAnchor="middle"
                    className="fill-slate-900 text-[10px] font-bold tabular-nums"
                  >
                    {formatRupees(tr.amountPaise)}
                  </text>
                </g>
              );
            })}

            {members.map((m) => {
              const pos = nodePositions.get(m.id);
              if (!pos) return null;
              const initials = m.name
                .split(' ')
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();
              const isHovered = hoveredMemberId === m.id;
              return (
                <g
                  key={m.id}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredMemberId(m.id)}
                  onMouseLeave={() => setHoveredMemberId(null)}
                >
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={isHovered ? 23 : 20}
                    fill={m.avatarColor}
                    stroke="#ffffff"
                    strokeWidth="3"
                  />
                  <text
                    x={pos.x}
                    y={pos.y + 4}
                    textAnchor="middle"
                    className="fill-white text-[11px] font-bold"
                  >
                    {initials}
                  </text>
                  <text
                    x={pos.x}
                    y={pos.y + 33}
                    textAnchor="middle"
                    className="fill-slate-700 text-[10px] font-semibold dark:fill-slate-300"
                  >
                    {m.name}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      {/* Daily Spend Trend */}
      <section className="min-w-0 rounded-2xl border border-[#e7e5df] bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          {t.dailySpendTrend}
        </h3>
        <div className="mt-4 flex h-36 items-end gap-1 sm:gap-2">
          {ledger.dailyTotals.length === 0 ? (
            <div className="w-full py-10 text-center text-xs text-slate-400">
              {t.noExpensesYet}
            </div>
          ) : (
            ledger.dailyTotals.slice(-8).map((d) => {
              const hPct = Math.max(10, Math.round((d.amountPaise / maxDaily) * 100));
              return (
                <div
                  key={d.date}
                  className="group flex min-w-0 flex-1 flex-col items-center gap-1.5"
                >
                  <span className="max-w-full truncate text-[9px] font-semibold text-slate-600 tabular-nums opacity-80 group-hover:opacity-100 sm:text-[10px] dark:text-slate-300">
                    {formatRupees(d.amountPaise)}
                  </span>
                  <div className="flex h-24 w-full items-end justify-center">
                    <div
                      className="w-full max-w-[36px] rounded-t-lg bg-[#0d6e5c] transition-all group-hover:bg-emerald-500"
                      style={{ height: `${hPct}%` }}
                    />
                  </div>
                  <span className="max-w-full truncate text-[9px] text-slate-400 tabular-nums sm:text-[10px]">
                    {d.date.slice(5)}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Paid vs Fair Share */}
      <section className="min-w-0 rounded-2xl border border-[#e7e5df] bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t.paidVsShareTitle}
          </h3>
          <div className="flex items-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300">
              <span className="h-2 w-2 rounded-xs bg-emerald-600" />
              {t.paid}
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300">
              <span className="h-2 w-2 rounded-xs bg-slate-400" />
              {t.share}
            </span>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {ledger.balances.map((b) => {
            const m = memberMap.get(b.memberId);
            const paidPct = Math.round((b.paidPaise / maxPaidOrOwed) * 100);
            const owedPct = Math.round((b.owedPaise / maxPaidOrOwed) * 100);
            return (
              <div key={b.memberId} className="space-y-1">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <span>{m?.name ?? 'Unknown'}</span>
                  <span className="text-[11px] font-normal text-slate-500 tabular-nums dark:text-slate-400">
                    {formatRupees(b.paidPaise)} / {formatRupees(b.owedPaise)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-emerald-600"
                    style={{ width: `${paidPct}%` }}
                  />
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-slate-400"
                    style={{ width: `${owedPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
