import { useMemo, useRef, useState } from 'react';
import { ImagePlus, QrCode, Receipt, X } from 'lucide-react';
import { useI18n } from '../i18n.tsx';
import { compressImageToDataUrl } from '../utils/image.ts';
import {
  computeExpenseSplits,
  formatRupees,
  formatRupeesInput,
  parseRupeesToPaise,
} from '../../shared/splitEngine.ts';
import type {
  Expense,
  ExpenseCategory,
  ExpensePayload,
  Group,
  Member,
  Recurrence,
  SplitMode,
} from '../../shared/types.ts';
import { CATEGORY_META } from '../../shared/types.ts';
import { Avatar } from './Avatar.tsx';

export function ExpenseModal({
  group,
  members,
  editingExpense,
  defaultPayerId,
  poolRemainingPaise,
  onClose,
  onSave,
}: {
  group: Group;
  members: Member[];
  editingExpense: Expense | null;
  defaultPayerId?: string;
  poolRemainingPaise?: number;
  onClose: () => void;
  onSave: (payload: ExpensePayload, editingId?: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const isPoolMode = group.groupMode === 'pool';
  const leaderMember = isPoolMode
    ? members.find((m) => m.id === group.leaderMemberId) ?? members[0]
    : null;
  const qrInputRef = useRef<HTMLInputElement | null>(null);
  const allMemberIds = useMemo(() => members.map((m) => m.id), [members]);

  const [title, setTitle] = useState(editingExpense?.title ?? '');
  const [amountStr, setAmountStr] = useState(
    editingExpense ? formatRupeesInput(editingExpense.amountPaise) : ''
  );
  const [category, setCategory] = useState<ExpenseCategory>(
    editingExpense?.category ?? 'food'
  );
  const [paidByMemberId, setPaidByMemberId] = useState(
    editingExpense?.paidByMemberId ??
      (isPoolMode ? leaderMember?.id : undefined) ??
      defaultPayerId ??
      members[0]?.id ??
      ''
  );
  const [splitMode, setSplitMode] = useState<Exclude<SplitMode, 'bill'>>(
    editingExpense && editingExpense.splitMode !== 'bill'
      ? editingExpense.splitMode
      : 'equal'
  );
  const [recurrence, setRecurrence] = useState<Recurrence>(
    editingExpense?.recurrence ?? 'none'
  );
  const [date, setDate] = useState(
    editingExpense?.date ?? new Date().toISOString().slice(0, 10)
  );
  const [notes, setNotes] = useState(editingExpense?.notes ?? '');
  const [qrImage, setQrImage] = useState(editingExpense?.qrImage ?? '');

  const payerMember = members.find((m) => m.id === paidByMemberId);
  const effectiveQrPreview = qrImage || payerMember?.qrImage || '';

  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (editingExpense && editingExpense.splitMode === 'equal') {
      return editingExpense.splits.map((s) => s.memberId);
    }
    return allMemberIds;
  });

  const [exactMap, setExactMap] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const m of members) {
      const existing = editingExpense?.splits.find((s) => s.memberId === m.id);
      map[m.id] =
        editingExpense?.splitMode === 'exact' && existing
          ? formatRupeesInput(existing.amountPaise)
          : '';
    }
    return map;
  });

  const [percentMap, setPercentMap] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    const even = members.length > 0 ? (100 / members.length).toFixed(2) : '0';
    members.forEach((m, idx) => {
      const existing = editingExpense?.splits.find((s) => s.memberId === m.id);
      if (editingExpense?.splitMode === 'percent') {
        map[m.id] = existing?.percentBps != null ? String(existing.percentBps / 100) : '0';
      } else if (idx === members.length - 1 && members.length > 0) {
        const prevSum = Number(even) * (members.length - 1);
        map[m.id] = (100 - prevSum).toFixed(2);
      } else {
        map[m.id] = even;
      }
    });
    return map;
  });

  const [sharesMap, setSharesMap] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const m of members) {
      const existing = editingExpense?.splits.find((s) => s.memberId === m.id);
      map[m.id] =
        editingExpense?.splitMode === 'shares' ? String(existing?.shares ?? 0) : '1';
    }
    return map;
  });

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const handleQrFile = async (file?: File) => {
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 720);
      setQrImage(compressed);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Invalid QR image');
    }
  };

  const buildPayload = (): ExpensePayload => {
    const basePaise = parseRupeesToPaise(amountStr || '0');
    if (isPoolMode) {
      return {
        title: title.trim(),
        category,
        amountPaise: Number.isFinite(basePaise) ? basePaise : 0,
        paidByMemberId: leaderMember?.id ?? paidByMemberId,
        splitMode: 'equal',
        recurrence: 'none',
        qrImage: undefined,
        date,
        notes,
        participants: members.map((m) => ({ memberId: m.id })),
      };
    }

    let participants: ExpensePayload['participants'] = [];

    if (splitMode === 'equal') {
      participants = selectedIds.map((memberId) => ({ memberId }));
    } else if (splitMode === 'exact') {
      participants = members.map((m) => ({
        memberId: m.id,
        exactPaise: parseRupeesToPaise(exactMap[m.id] || '0'),
      }));
    } else if (splitMode === 'percent') {
      participants = members.map((m) => ({
        memberId: m.id,
        percent: Number(percentMap[m.id] || 0),
      }));
    } else if (splitMode === 'shares') {
      participants = members.map((m) => ({
        memberId: m.id,
        shares: Number(sharesMap[m.id] || 0),
      }));
    }

    return {
      title: title.trim(),
      category,
      amountPaise: Number.isFinite(basePaise) ? basePaise : 0,
      paidByMemberId,
      splitMode,
      recurrence,
      qrImage: qrImage || undefined,
      date,
      notes,
      participants,
    };
  };

  const preview = (() => {
    try {
      const payload = buildPayload();
      const computed = computeExpenseSplits(
        { ...payload, title: payload.title || 'Preview' },
        new Set(allMemberIds)
      );
      return { ok: true as const, computed };
    } catch (err) {
      return {
        ok: false as const,
        message: err instanceof Error ? err.message : 'Invalid split values',
      };
    }
  })();

  const exactAllocatedPaise = useMemo(
    () =>
      members.reduce(
        (sum, m) => sum + (parseRupeesToPaise(exactMap[m.id] || '0') || 0),
        0
      ),
    [members, exactMap]
  );

  const percentTotal = useMemo(
    () => members.reduce((sum, m) => sum + (Number(percentMap[m.id]) || 0), 0),
    [members, percentMap]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setSubmitting(true);
    try {
      await onSave(buildPayload(), editingExpense?.id);
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save expense');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2.5 backdrop-blur-xs sm:p-6">
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[#e7e5df] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#e7e5df] px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <Receipt className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingExpense
                  ? t.editExpense
                  : isPoolMode
                  ? t.deductBalanceTitle
                  : t.addExpenseTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {group.emoji} {group.name}
                {isPoolMode && poolRemainingPaise !== undefined
                  ? ` · ${t.poolRemainingTitle}: ${formatRupees(poolRemainingPaise)}`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-7">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.description}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t.descriptionPlaceholder}
                className="mt-1.5 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isPoolMode ? t.deductAmountRupees : t.amountRupees}
              </label>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-slate-400">
                  ₹
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] py-2.5 pr-3.5 pl-8 text-sm font-semibold text-slate-900 tabular-nums focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              {isPoolMode && poolRemainingPaise !== undefined && (
                <div className="mt-1 text-[11px] font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
                  {t.poolAfterDeduction(
                    formatRupees(
                      poolRemainingPaise +
                        (editingExpense?.amountPaise ?? 0) -
                        (Number.isFinite(parseRupeesToPaise(amountStr || '0'))
                          ? parseRupeesToPaise(amountStr || '0')
                          : 0)
                    )
                  )}
                </div>
              )}
            </div>

            <div className="sm:col-span-6">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isPoolMode ? t.poolDeductedLabel : t.paidBy}
              </label>
              {isPoolMode ? (
                <div className="mt-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                  {t.poolPaidByLabel(leaderMember?.name ?? 'Leader')}
                </div>
              ) : (
                <select
                  value={paidByMemberId}
                  onChange={(e) => setPaidByMemberId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.category}
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="mt-1.5 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-2.5 py-2.5 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {(Object.keys(CATEGORY_META) as ExpenseCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {t.categories[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.date}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-2.5 py-2.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          {!isPoolMode && (
            <>
              {/* Upload QR Screenshot for Payee */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e7e5df] bg-[#fbfaf7] p-3 dark:border-slate-800 dark:bg-slate-800/50">
            <div className="flex items-center gap-3">
              {effectiveQrPreview ? (
                <img
                  src={effectiveQrPreview}
                  alt="Payer QR"
                  className="h-14 w-14 rounded-xl border border-slate-200 bg-white object-contain p-0.5"
                />
              ) : (
                <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400 dark:border-slate-700 dark:bg-slate-900">
                  <QrCode className="h-5 w-5" />
                </span>
              )}
              <div>
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {t.uploadYourQrLabel}
                </div>
                {effectiveQrPreview && (
                  <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    ✓ {t.qrSavedNote}
                  </div>
                )}
              </div>
            </div>

            <div>
              <input
                ref={qrInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleQrFile(e.target.files?.[0])}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => qrInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                {effectiveQrPreview ? t.replaceQrBtn : t.uploadQrBtn}
              </button>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t.splitMethod}
            </label>
            <select
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as Recurrence)}
              className="rounded-lg border border-[#e7e5df] bg-[#fbfaf7] px-2 py-1 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-800"
            >
              {(['none', 'weekly', 'monthly'] as const).map((r) => (
                <option key={r} value={r}>
                  {t.recurrence}: {t.recurrenceLabels[r]}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-2xl border border-[#e7e5df] bg-[#f6f5f1] p-1 sm:grid-cols-4 dark:border-slate-700 dark:bg-slate-800">
            {(['equal', 'exact', 'percent', 'shares'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSplitMode(mode)}
                className={`rounded-xl px-2 py-2 text-xs font-semibold transition ${
                  splitMode === mode
                    ? 'bg-[#0d6e5c] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {t.splitModes[mode]}
              </button>
            ))}
          </div>

          <div className="mt-4 rounded-2xl border border-[#e7e5df] bg-[#fbfaf7] p-4 dark:border-slate-800 dark:bg-slate-800/50">
            {splitMode === 'equal' && (
              <div>
                <div className="mb-3 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    {t.selectedCount(selectedIds.length, members.length)}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedIds(allMemberIds)}
                      className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      {t.all}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="font-semibold text-slate-500 hover:underline"
                    >
                      {t.none}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {members.map((m) => {
                    const checked = selectedIds.includes(m.id);
                    const computedSplit = preview.ok
                      ? preview.computed.splits.find((s) => s.memberId === m.id)
                      : undefined;
                    return (
                      <label
                        key={m.id}
                        className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 transition ${
                          checked
                            ? 'border-emerald-300 bg-white dark:border-emerald-700 dark:bg-slate-900'
                            : 'border-[#e7e5df] bg-white/50 opacity-65 dark:border-slate-700 dark:bg-slate-900/40'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedIds([...selectedIds, m.id]);
                              } else {
                                setSelectedIds(selectedIds.filter((id) => id !== m.id));
                              }
                            }}
                            className="h-4 w-4 rounded accent-[#0d6e5c]"
                          />
                          <Avatar member={m} size="xs" />
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            {m.name}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-slate-700 tabular-nums dark:text-slate-200">
                          {checked && computedSplit
                            ? formatRupees(computedSplit.amountPaise)
                            : '—'}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {splitMode === 'exact' && (
              <div>
                <div className="mb-3 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    {t.enterPerPerson}
                  </span>
                  {(() => {
                    const target = parseRupeesToPaise(amountStr || '0') || 0;
                    const diff = target - exactAllocatedPaise;
                    return (
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold tabular-nums ${
                          diff === 0 && target > 0
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {diff === 0
                          ? t.matched
                          : `${t.remaining} ${formatRupees(diff)}`}
                      </span>
                    );
                  })()}
                </div>
                <div className="space-y-2">
                  {members.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#e7e5df] bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Avatar member={m} size="xs" />
                        <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {m.name}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="text-xs text-slate-400">₹</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={exactMap[m.id] ?? ''}
                          onChange={(e) =>
                            setExactMap({ ...exactMap, [m.id]: e.target.value })
                          }
                          placeholder="0"
                          className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-right text-xs font-semibold tabular-nums focus:border-emerald-500 focus:outline-none sm:w-28 sm:px-2.5 dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {splitMode === 'percent' && (
              <div>
                <div className="mb-3 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      const even = (100 / members.length).toFixed(2);
                      const next: Record<string, string> = {};
                      members.forEach((m, idx) => {
                        if (idx === members.length - 1) {
                          next[m.id] = (100 - Number(even) * (members.length - 1)).toFixed(2);
                        } else {
                          next[m.id] = even;
                        }
                      });
                      setPercentMap(next);
                    }}
                    className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                  >
                    {t.splitEvenly}
                  </button>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-semibold tabular-nums ${
                      Math.abs(percentTotal - 100) < 0.01
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {t.totalPercent} {percentTotal.toFixed(1)}% / 100%
                  </span>
                </div>
                <div className="space-y-2">
                  {members.map((m) => {
                    const computedSplit = preview.ok
                      ? preview.computed.splits.find((s) => s.memberId === m.id)
                      : undefined;
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[#e7e5df] bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                      >
                        <div className="flex items-center gap-2">
                          <Avatar member={m} size="xs" />
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            {m.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-slate-400 tabular-nums">
                            {computedSplit
                              ? formatRupees(computedSplit.amountPaise)
                              : '—'}
                          </span>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max="100"
                              value={percentMap[m.id] ?? '0'}
                              onChange={(e) =>
                                setPercentMap({ ...percentMap, [m.id]: e.target.value })
                              }
                              className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-right text-xs font-semibold tabular-nums focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                            />
                            <span className="text-xs text-slate-500">%</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {splitMode === 'shares' && (
              <div>
                <p className="mb-3 text-xs text-slate-600 dark:text-slate-300">
                  {t.sharesHint}
                </p>
                <div className="space-y-2">
                  {members.map((m) => {
                    const val = Number(sharesMap[m.id] || 0);
                    const computedSplit = preview.ok
                      ? preview.computed.splits.find((s) => s.memberId === m.id)
                      : undefined;
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[#e7e5df] bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                      >
                        <div className="flex items-center gap-2">
                          <Avatar member={m} size="xs" />
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            {m.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            {computedSplit
                              ? formatRupees(computedSplit.amountPaise)
                              : formatRupees(0)}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setSharesMap({
                                  ...sharesMap,
                                  [m.id]: String(Math.max(0, val - 0.5)),
                                })
                              }
                              className="h-6 w-6 rounded-md border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              value={sharesMap[m.id] ?? '1'}
                              onChange={(e) =>
                                setSharesMap({ ...sharesMap, [m.id]: e.target.value })
                              }
                              className="w-14 rounded-lg border border-slate-200 px-1.5 py-1 text-center text-xs font-semibold tabular-nums focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setSharesMap({
                                  ...sharesMap,
                                  [m.id]: String(val + 0.5),
                                })
                              }
                              className="h-6 w-6 rounded-md border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
            </>
          )}

          <div className="mt-4">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t.noteOptional}
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t.optionalNotePlaceholder}
              className="mt-1.5 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3.5 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {(submitError || !preview.ok) && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
              {submitError || (!preview.ok ? preview.message : '')}
            </div>
          )}

          <div className="mt-6 flex items-center justify-end gap-2 border-t border-[#e7e5df] pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#e7e5df] bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting || !preview.ok}
              className="rounded-xl bg-[#0d6e5c] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#095648] disabled:opacity-45"
            >
              {submitting
                ? t.saving
                : editingExpense
                ? t.saveChanges
                : isPoolMode
                ? t.deductExpense
                : t.addExpense}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
