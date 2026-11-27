import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Handshake,
  Pencil,
  QrCode,
  ReceiptText,
  Repeat,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n.tsx';
import { formatRupees } from '../../shared/splitEngine.ts';
import type {
  Expense,
  ExpenseCategory,
  GroupDetail,
  Member,
  Settlement,
} from '../../shared/types.ts';
import { CATEGORY_META } from '../../shared/types.ts';
import { Avatar } from './Avatar.tsx';

type TimelineItem =
  | { kind: 'expense'; date: string; createdAt: string; data: Expense }
  | { kind: 'settlement'; date: string; createdAt: string; data: Settlement };

export function ExpenseList({
  detail,
  viewingMemberId,
  onEditExpense,
  onRepeatExpense,
  onDeleteExpense,
  onDeleteSettlement,
  onInspectProof,
  onAddExpense,
}: {
  detail: GroupDetail;
  viewingMemberId: string | null;
  onEditExpense: (expense: Expense) => void;
  onRepeatExpense: (expenseId: string) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
  onDeleteSettlement: (settlementId: string) => Promise<void>;
  onInspectProof: (settlement: Settlement) => void;
  onAddExpense: () => void;
}) {
  const { t } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [expandedId, setExpandedId] = useState<string | null>(
    detail.expenses.find((e) => e.splitMode === 'bill')?.id ?? null
  );
  const [previewBill, setPreviewBill] = useState<{ title: string; image: string } | null>(null);

  const memberMap = useMemo(
    () => new Map<string, Member>(detail.members.map((m) => [m.id, m])),
    [detail.members]
  );

  const timeline = useMemo(() => {
    const items: TimelineItem[] = [
      ...detail.expenses.map((e) => ({
        kind: 'expense' as const,
        date: e.date,
        createdAt: e.createdAt,
        data: e,
      })),
      ...detail.settlements.map((s) => ({
        kind: 'settlement' as const,
        date: s.date,
        createdAt: s.createdAt,
        data: s,
      })),
    ];

    items.sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return b.createdAt.localeCompare(a.createdAt);
    });

    const q = searchQuery.trim().toLowerCase();

    return items.filter((item) => {
      if (item.kind === 'expense') {
        if (categoryFilter !== 'all' && item.data.category !== categoryFilter) {
          return false;
        }
        if (viewingMemberId) {
          const involved =
            item.data.paidByMemberId === viewingMemberId ||
            item.data.splits.some((s) => s.memberId === viewingMemberId);
          if (!involved) return false;
        }
        if (q) {
          const payerName = memberMap.get(item.data.paidByMemberId)?.name.toLowerCase() ?? '';
          return (
            item.data.title.toLowerCase().includes(q) ||
            item.data.notes.toLowerCase().includes(q) ||
            payerName.includes(q)
          );
        }
        return true;
      }

      if (categoryFilter !== 'all') return false;
      if (viewingMemberId) {
        const involved =
          item.data.fromMemberId === viewingMemberId ||
          item.data.toMemberId === viewingMemberId;
        if (!involved) return false;
      }
      if (q) {
        const fromName = memberMap.get(item.data.fromMemberId)?.name.toLowerCase() ?? '';
        const toName = memberMap.get(item.data.toMemberId)?.name.toLowerCase() ?? '';
        return (
          fromName.includes(q) ||
          toName.includes(q) ||
          item.data.method.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [
    detail.expenses,
    detail.settlements,
    searchQuery,
    categoryFilter,
    viewingMemberId,
    memberMap,
  ]);

  const isGroupPool = detail.group.groupMode === 'pool';

  return (
    <section className="rounded-2xl border border-[#e7e5df] bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {isGroupPool
              ? t.tripDeductionsTitle(timeline.length)
              : t.expensesAndPayments(timeline.length)}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {isGroupPool ? t.tripDeductionsHint : t.clickExpenseHint}
          </p>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
          <div className="relative min-w-0 flex-1 sm:w-44">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | ExpenseCategory)}
            className="w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none sm:w-auto dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="all">{t.allCategories}</option>
            {(Object.keys(CATEGORY_META) as ExpenseCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {t.categories[cat]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {timeline.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-200 bg-[#fbfaf7] p-8 text-center dark:border-slate-700 dark:bg-slate-800/40">
          <ReceiptText className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            {t.noExpensesYet}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t.addFirstExpenseHint}
          </p>
          {detail.expenses.length === 0 && (
            <button
              type="button"
              onClick={onAddExpense}
              className="mt-4 rounded-xl bg-[#0d6e5c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#095648]"
            >
              + {t.addExpense}
            </button>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-2.5">
          {timeline.map((item) => {
            if (item.kind === 'settlement') {
              const s = item.data;
              const from = memberMap.get(s.fromMemberId);
              const to = memberMap.get(s.toMemberId);
              const isPending = s.status === 'pending';
              const isRejected = s.status === 'rejected';

              return (
                <div
                  key={`settlement-${s.id}`}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                    isPending
                      ? 'border-amber-200 bg-amber-50/55 dark:border-amber-900 dark:bg-amber-950/30'
                      : isRejected
                      ? 'border-rose-200 bg-rose-50/45 dark:border-rose-900 dark:bg-rose-950/30'
                      : 'border-emerald-200/80 bg-emerald-50/45 dark:border-emerald-900 dark:bg-emerald-950/30'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {s.proofImage ? (
                      <button
                        type="button"
                        onClick={() => onInspectProof(s)}
                        className="shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs transition hover:scale-105"
                        title={t.viewAndVerify}
                      >
                        <img
                          src={s.proofImage}
                          alt="Payment proof"
                          className="h-10 w-10 object-cover"
                        />
                      </button>
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300">
                        <Handshake className="h-4 w-4" />
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <span>{from?.name ?? 'Unknown'}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-emerald-600" />
                        <span>{to?.name ?? 'Unknown'}</span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700">
                          {s.method}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isPending
                              ? 'bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-200'
                              : isRejected
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-900 dark:text-rose-200'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200'
                          }`}
                        >
                          {isPending
                            ? t.statusPending
                            : isRejected
                            ? t.statusRejected
                            : t.statusVerified}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {s.date}
                        {s.rejectionReason
                          ? ` · ${s.rejectionReason}`
                          : s.note
                          ? ` · ${s.note}`
                          : ` · ${t.paymentRecorded}`}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        isPending
                          ? 'text-amber-700 dark:text-amber-400'
                          : isRejected
                          ? 'text-rose-600 line-through'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatRupees(s.amountPaise)}
                    </span>

                    {s.proofImage && (
                      <button
                        type="button"
                        onClick={() => onInspectProof(s)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-300"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        {isPending ? t.viewAndVerify : t.proofScreenshotLabel}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(t.deleteSettlementConfirm)) {
                          void onDeleteSettlement(s.id);
                        }
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950"
                      title={t.delete}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            }

            const exp = item.data;
            const payer = memberMap.get(exp.paidByMemberId);
            const cat = CATEGORY_META[exp.category] ?? CATEGORY_META.other;
            const expanded = expandedId === exp.id;
            const payeeQr = exp.qrImage || payer?.qrImage || '';
            const isPoolMode = detail.group.groupMode === 'pool';

            return (
              <div
                key={`expense-${exp.id}`}
                className={`overflow-hidden rounded-xl border transition ${
                  expanded
                    ? 'border-emerald-300 bg-white shadow-xs dark:border-emerald-700 dark:bg-slate-900'
                    : 'border-[#e7e5df] bg-[#fbfaf7]/60 hover:border-slate-300 hover:bg-white dark:border-slate-800 dark:bg-slate-800/40 dark:hover:bg-slate-800/80'
                }`}
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setExpandedId(expanded ? null : exp.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setExpandedId(expanded ? null : exp.id);
                    }
                  }}
                  className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold"
                      style={{ backgroundColor: cat.bg, color: cat.color }}
                      title={t.categories[exp.category]}
                    >
                      {cat.label.slice(0, 2).toUpperCase()}
                    </span>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {exp.title}
                        </span>
                        {!isPoolMode && (
                          <span className="rounded-full border border-[#e7e5df] bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {t.splitModes[exp.splitMode]}
                          </span>
                        )}
                        {!isPoolMode && payeeQr && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                            <QrCode className="h-2.5 w-2.5" />
                            QR
                          </span>
                        )}
                        {exp.billImage && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            <ReceiptText className="h-2.5 w-2.5" />
                            {t.billAttachedBadge}
                          </span>
                        )}
                        {!isPoolMode && exp.recurrence !== 'none' && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                            <Repeat className="h-2.5 w-2.5" />
                            {t.recurrenceLabels[exp.recurrence]}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          {isPoolMode ? t.deductedFromPoolTag : t.paidByLabel}{' '}
                          <strong className="font-medium text-slate-700 dark:text-slate-200">
                            {payer?.name ?? 'Unknown'}
                          </strong>
                        </span>
                        <span>·</span>
                        <span>{exp.date}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        isPoolMode
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {isPoolMode ? '-' : ''}
                      {formatRupees(exp.amountPaise)}
                    </span>
                    {expanded ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                </div>

                {expanded && (
                  <div className="border-t border-[#e7e5df] bg-[#fbfaf7] px-4 py-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                    {exp.notes && (
                      <p className="mb-3 rounded-lg bg-white px-3 py-2 text-slate-600 ring-1 ring-[#e7e5df] dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-800">
                        {exp.notes}
                      </p>
                    )}

                    {!isPoolMode && payeeQr && (
                      <div className="mb-3 flex items-center gap-3 rounded-xl border border-emerald-200 bg-white p-2.5 dark:border-emerald-900 dark:bg-slate-900">
                        <img
                          src={payeeQr}
                          alt={`${payer?.name ?? 'Payer'} QR`}
                          className="h-16 w-16 rounded-lg border border-slate-200 object-contain p-0.5"
                        />
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {payer?.name} — {t.uploadedQrBadge}
                          </div>
                          {payer?.upiId && (
                            <div className="font-mono text-[11px] text-slate-500">
                              {payer.upiId}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {exp.billImage && (
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white p-2.5 dark:border-amber-900/70 dark:bg-slate-900">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setPreviewBill({ title: exp.title, image: exp.billImage })}
                            className="shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 transition hover:opacity-90 dark:border-slate-700 dark:bg-slate-950"
                            title={t.viewFullBill}
                          >
                            <img
                              src={exp.billImage}
                              alt={`${exp.title} bill`}
                              className="h-16 w-16 object-cover"
                            />
                          </button>
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {t.uploadedBillTitle}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {t.uploadedBillHint}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewBill({ title: exp.title, image: exp.billImage })}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
                        >
                          <ReceiptText className="h-3.5 w-3.5" />
                          {t.viewFullBill}
                        </button>
                      </div>
                    )}

                    {exp.splitMode === 'bill' && exp.items && exp.items.length > 0 && (
                      <div className="mb-3 overflow-hidden rounded-xl border border-[#e7e5df] bg-white dark:border-slate-800 dark:bg-slate-900">
                        <table className="w-full text-left text-[11px]">
                          <thead className="border-b border-slate-100 bg-slate-50 text-[10px] font-semibold text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                            <tr>
                              <th className="px-2 py-2 sm:px-3">{t.itemCol}</th>
                              <th className="px-1.5 py-2 text-center sm:px-2">{t.qtyCol}</th>
                              <th className="px-1.5 py-2 text-right sm:px-2">{t.priceCol}</th>
                              <th className="px-2 py-2 text-right sm:px-3">{t.amountCol}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {exp.items.map((line) => (
                              <tr key={line.id}>
                                <td className="px-2 py-2 break-words sm:px-3">
                                  <div className="font-medium text-slate-800 dark:text-slate-200">
                                    {line.name}
                                  </div>
                                  {!isPoolMode && (
                                    <div className="mt-1 flex flex-wrap gap-1">
                                      {line.memberIds.map((mid) => {
                                        const m = memberMap.get(mid);
                                        return (
                                          <span
                                            key={mid}
                                            className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                          >
                                            <Avatar member={m} size="xs" />
                                            {m?.name}
                                          </span>
                                        );
                                      })}
                                    </div>
                                  )}
                                </td>
                                <td className="px-1.5 py-2 text-center text-slate-500 tabular-nums sm:px-2">
                                  {line.qty}
                                </td>
                                <td className="px-1.5 py-2 text-right text-slate-500 tabular-nums sm:px-2">
                                  {formatRupees(
                                    line.unitPricePaise ??
                                      Math.round(line.amountPaise / Math.max(1, line.qty))
                                  )}
                                </td>
                                <td className="px-2 py-2 text-right font-semibold text-slate-900 tabular-nums sm:px-3 dark:text-slate-100">
                                  {formatRupees(line.amountPaise)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {(exp.taxPaise > 0 || exp.tipPaise > 0 || exp.discountPaise > 0) && (
                          <div className="flex flex-wrap gap-4 border-t border-slate-100 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 tabular-nums dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                            {exp.taxPaise > 0 && (
                              <span>
                                {t.taxGstLabel}: {formatRupees(exp.taxPaise)}
                              </span>
                            )}
                            {exp.tipPaise > 0 && (
                              <span>
                                {t.tipServiceLabel}: {formatRupees(exp.tipPaise)}
                              </span>
                            )}
                            {exp.discountPaise > 0 && (
                              <span className="text-emerald-700 dark:text-emerald-400">
                                {t.discountLabel}: -{formatRupees(exp.discountPaise)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {!isPoolMode && (
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {exp.splits.map((s) => {
                          const m = memberMap.get(s.memberId);
                          return (
                            <div
                              key={s.id}
                              className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-[#e7e5df] dark:bg-slate-900 dark:ring-slate-800"
                            >
                              <div className="flex items-center gap-2">
                                <Avatar member={m} size="xs" />
                                <span className="font-medium text-slate-800 dark:text-slate-200">
                                  {m?.name ?? 'Unknown'}
                                </span>
                                {s.percentBps !== null && (
                                  <span className="text-[10px] text-slate-400 tabular-nums">
                                    ({(s.percentBps / 100).toFixed(1)}%)
                                  </span>
                                )}
                                {s.shares !== null && (
                                  <span className="text-[10px] text-slate-400 tabular-nums">
                                    ({s.shares}x)
                                  </span>
                                )}
                              </div>
                              <span className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                                {formatRupees(s.amountPaise)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => void onRepeatExpense(exp.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950 dark:text-indigo-300"
                      >
                        <Repeat className="h-3 w-3" />
                        {t.repeat}
                      </button>
                      {exp.splitMode !== 'bill' && (
                        <button
                          type="button"
                          onClick={() => onEditExpense(exp)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#e7e5df] bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <Pencil className="h-3 w-3" />
                          {t.edit}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(t.deleteExpenseConfirm(exp.title))) {
                            void onDeleteExpense(exp.id);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                        {t.delete}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {previewBill && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewBill(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#e7e5df] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-[#e7e5df] px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ReceiptText className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {previewBill.title} — {t.uploadedBillTitle}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewBill(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-auto bg-slate-50 p-4 dark:bg-slate-950">
              <img
                src={previewBill.image}
                alt={`${previewBill.title} original bill`}
                className="mx-auto max-h-[75vh] w-auto rounded-xl object-contain shadow-xs"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
