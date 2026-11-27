import { useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  IndianRupee,
  Pencil,
  Users,
  Wallet,
} from 'lucide-react';
import { useI18n } from '../i18n.tsx';
import {
  formatRupees,
  formatRupeesInput,
  parseRupeesToPaise,
} from '../../shared/splitEngine.ts';
import type { GroupDetail } from '../../shared/types.ts';
import { Avatar } from './Avatar.tsx';

export function SummaryStrip({
  detail,
  viewingMemberId,
  onManageMembers,
  onUpdateBudget,
}: {
  detail: GroupDetail;
  viewingMemberId: string | null;
  onManageMembers: () => void;
  onUpdateBudget: (budgetPaise: number | null) => Promise<void>;
}) {
  const { t } = useI18n();
  const { group, members, expenses, ledger } = detail;
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetStr, setBudgetStr] = useState(
    group.budgetPaise ? formatRupeesInput(group.budgetPaise) : ''
  );

  const isPoolMode = group.groupMode === 'pool';
  const leaderMember = isPoolMode
    ? members.find((m) => m.id === group.leaderMemberId) ?? members[0]
    : null;
  const allSettled = ledger.outstandingPaise === 0;
  const viewingMember = members.find((m) => m.id === viewingMemberId);
  const viewingBalance = viewingMemberId
    ? ledger.balances.find((b) => b.memberId === viewingMemberId)
    : null;

  const budgetPaise = group.budgetPaise ?? 0;
  const poolRemainingPaise = isPoolMode ? ledger.poolRemainingPaise : 0;
  const poolLeftPct =
    budgetPaise > 0
      ? Math.max(0, Math.min(100, Math.round((poolRemainingPaise / budgetPaise) * 100)))
      : 0;
  const budgetPct =
    budgetPaise > 0 ? Math.round((ledger.totalSpentPaise / budgetPaise) * 100) : 0;
  const overBudget = budgetPaise > 0 && ledger.totalSpentPaise > budgetPaise;
  const qrOrUpiReadyCount = members.filter(
    (m) => m.qrImage || m.upiId.includes('@')
  ).length;
  const perMemberUpfrontPaise =
    isPoolMode && members.length > 0 ? Math.round(budgetPaise / members.length) : 0;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {/* Total Spend / Remaining Pool Balance Card */}
      <div className="rounded-2xl border border-[#e7e5df] bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
          <span>{isPoolMode ? t.poolRemainingTitle : t.totalGroupSpend}</span>
          <span className="rounded-lg bg-slate-100 p-1.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <IndianRupee className="h-3.5 w-3.5" />
          </span>
        </div>
        <div
          className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
            isPoolMode && poolRemainingPaise < 0
              ? 'text-rose-600 dark:text-rose-400'
              : isPoolMode
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-slate-900 dark:text-slate-100'
          }`}
        >
          {formatRupees(isPoolMode ? poolRemainingPaise : ledger.totalSpentPaise)}
        </div>

        {editingBudget ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const paise = parseRupeesToPaise(budgetStr || '0');
              await onUpdateBudget(paise > 0 ? paise : null);
              setEditingBudget(false);
            }}
            className="mt-2 flex items-center gap-1.5"
          >
            <input
              type="number"
              step="1"
              min="0"
              value={budgetStr}
              onChange={(e) => setBudgetStr(e.target.value)}
              placeholder="25000"
              className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold tabular-nums dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#0d6e5c] px-2 py-1 text-[11px] font-semibold text-white"
            >
              OK
            </button>
            <button
              type="button"
              onClick={() => setEditingBudget(false)}
              className="text-[11px] text-slate-400"
            >
              ✕
            </button>
          </form>
        ) : budgetPaise > 0 ? (
          <div className="mt-2 space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span
                className={
                  overBudget
                    ? 'font-semibold text-rose-600'
                    : 'text-slate-500 dark:text-slate-400'
                }
              >
                {overBudget
                  ? t.overBudget
                  : isPoolMode
                  ? `${poolLeftPct}% ${t.poolStartingTotal(formatRupees(budgetPaise))}`
                  : `${budgetPct}% ${t.budgetOf(formatRupees(budgetPaise))}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setBudgetStr(formatRupeesInput(budgetPaise));
                  setEditingBudget(true);
                }}
                className="text-slate-400 hover:text-emerald-700"
                title={t.setBudget}
              >
                <Pencil className="h-3 w-3" />
              </button>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all ${
                  overBudget
                    ? 'bg-rose-500'
                    : isPoolMode
                    ? poolLeftPct <= 15
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                    : budgetPct >= 85
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${isPoolMode ? poolLeftPct : Math.min(100, budgetPct)}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="mt-1 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t.expensesLogged(expenses.length)}</span>
            <button
              type="button"
              onClick={() => {
                setBudgetStr('');
                setEditingBudget(true);
              }}
              className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              + {t.setBudget}
            </button>
          </div>
        )}
      </div>

      {/* Pending / Personal Net / Deducted Card */}
      <div className="rounded-2xl border border-[#e7e5df] bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
          <span>
            {isPoolMode
              ? t.poolDeductedLabel
              : viewingMember
              ? t.personalNet(viewingMember.name)
              : t.pendingToSettle}
          </span>
          <span
            className={`rounded-lg p-1.5 ${
              allSettled
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                : 'bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
            }`}
          >
            {allSettled ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <Wallet className="h-3.5 w-3.5" />
            )}
          </span>
        </div>

        {isPoolMode ? (
          <>
            <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
              {formatRupees(ledger.totalSpentPaise)}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t.expensesLogged(expenses.length)}
              {leaderMember ? ` · ${t.poolLeaderBadge(leaderMember.name)}` : ''}
            </div>
          </>
        ) : viewingBalance ? (
          <>
            <div
              className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
                viewingBalance.netBalancePaise > 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : viewingBalance.netBalancePaise < 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-500'
              }`}
            >
              {viewingBalance.netBalancePaise > 0 ? '+' : ''}
              {viewingBalance.netBalancePaise === 0
                ? t.settled
                : formatRupees(viewingBalance.netBalancePaise)}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {t.paid} {formatRupees(viewingBalance.paidPaise)} · {t.share}{' '}
              {formatRupees(viewingBalance.owedPaise)}
            </div>
          </>
        ) : (
          <>
            <div
              className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
                allSettled
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {allSettled ? t.allSettled : formatRupees(ledger.outstandingPaise)}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {ledger.pendingVerificationPaise > 0 ? (
                <span className="font-semibold text-amber-700 dark:text-amber-400">
                  {t.awaitingVerifyBadge(formatRupees(ledger.pendingVerificationPaise))}
                </span>
              ) : allSettled ? (
                t.noPendingPayments
              ) : (
                t.paymentsNeeded(ledger.simplifiedTransfers.length)
              )}
            </div>
          </>
        )}
      </div>

      {/* Debt Optimizer / Trip Contributions Card */}
      <div className="rounded-2xl border border-[#e7e5df] bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
          <span>
            {isPoolMode
              ? leaderMember
                ? t.poolLeaderBadge(leaderMember.name)
                : t.tripGroupTag
              : t.debtOptimizer}
          </span>
          <span className="rounded-lg bg-emerald-50 p-1.5 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <ArrowRightLeft className="h-3.5 w-3.5" />
          </span>
        </div>
        {isPoolMode ? (
          <>
            <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
              {formatRupees(perMemberUpfrontPaise)}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {poolRemainingPaise >= 0 ? (
                <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                  {t.poolPerMemberContributed(formatRupees(perMemberUpfrontPaise))}
                </span>
              ) : (
                <span className="font-semibold text-rose-600 dark:text-rose-400">
                  {t.overBudget}
                </span>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
              {t.transfersCount(ledger.simplifiedTransfers.length)}
            </div>
            <div className="mt-1 text-xs">
              {ledger.transfersSaved > 0 ? (
                <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                  {t.savedPayments(ledger.transfersSaved, ledger.rawTransfers.length)}
                </span>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">
                  {t.minCashFlowActive}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      {/* Members & QR/UPI Card */}
      <button
        type="button"
        onClick={onManageMembers}
        className="group rounded-2xl border border-[#e7e5df] bg-white p-4 text-left shadow-xs transition hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-700"
      >
        <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
          <span>{t.members}</span>
          <span className="rounded-lg bg-slate-100 p-1.5 text-slate-600 group-hover:bg-emerald-50 group-hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-300">
            <Users className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="mt-2 flex items-center justify-between">
          <div className="flex -space-x-2">
            {members.slice(0, 5).map((m) => (
              <Avatar key={m.id} member={m} size="sm" />
            ))}
            {members.length > 5 && (
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700 ring-2 ring-white dark:bg-slate-700 dark:text-slate-200 dark:ring-slate-900">
                +{members.length - 5}
              </span>
            )}
          </div>
          <span className="text-xs font-semibold text-emerald-700 group-hover:underline dark:text-emerald-400">
            {t.manage}
          </span>
        </div>
        <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {t.peopleInGroup(members.length, qrOrUpiReadyCount)}
        </div>
      </button>
    </div>
  );
}
