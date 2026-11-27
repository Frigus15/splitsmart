import { useState } from 'react';
import { ArrowRight, CheckCircle2, QrCode, ShieldCheck } from 'lucide-react';
import { useI18n } from '../i18n.tsx';
import { formatRupees } from '../../shared/splitEngine.ts';
import type { DebtTransfer, GroupDetail, Member, Settlement } from '../../shared/types.ts';
import { Avatar } from './Avatar.tsx';

export function BalancePanel({
  detail,
  viewingMemberId,
  onSettleTransfer,
  onOpenUpiQr,
  onInspectProof,
}: {
  detail: GroupDetail;
  viewingMemberId: string | null;
  onSettleTransfer: (transfer: DebtTransfer) => void;
  onOpenUpiQr: (transfer: DebtTransfer) => void;
  onInspectProof: (settlement: Settlement) => void;
}) {
  const { t } = useI18n();
  const [viewMode, setViewMode] = useState<'simplified' | 'raw'>('simplified');
  const { group, members, settlements, ledger } = detail;
  const isPoolMode = group.groupMode === 'pool';
  const leaderMember = isPoolMode
    ? members.find((m) => m.id === group.leaderMemberId) ?? members[0]
    : null;
  const memberMap = new Map<string, Member>(members.map((m) => [m.id, m]));
  const maxAbsNet = Math.max(
    1,
    ...ledger.balances.map((b) => Math.abs(b.netBalancePaise))
  );
  const sortedBalances = [...ledger.balances].sort(
    (a, b) => b.netBalancePaise - a.netBalancePaise
  );

  const pendingSettlements = settlements.filter((s) => s.status === 'pending');
  const transfers =
    viewMode === 'simplified' ? ledger.simplifiedTransfers : ledger.rawTransfers;
  const poolWithinBudget = isPoolMode && ledger.poolRemainingPaise >= 0;

  if (isPoolMode) {
    const perMemberUpfrontPaise =
      members.length > 0 ? Math.round(ledger.poolBudgetPaise / members.length) : 0;
    const usedPct =
      ledger.poolBudgetPaise > 0
        ? Math.min(100, Math.round((ledger.totalSpentPaise / ledger.poolBudgetPaise) * 100))
        : 0;

    return (
      <div className="space-y-4">
        {/* Trip Budget Pool Balance */}
        <section className="rounded-2xl border border-[#e7e5df] bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {t.poolRemainingTitle}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {poolWithinBudget
                  ? t.poolActiveDesc(
                      formatRupees(ledger.poolRemainingPaise),
                      leaderMember?.name ?? 'Leader'
                    )
                  : t.poolOverBudgetDesc(formatRupees(Math.abs(ledger.poolRemainingPaise)))}
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                poolWithinBudget
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
              }`}
            >
              {usedPct}% {t.usedLabel}
            </span>
          </div>

          <div
            className={`mt-4 flex items-center gap-3 rounded-xl border p-4 ${
              poolWithinBudget
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200'
                : 'border-rose-200 bg-rose-50/70 text-rose-900 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200'
            }`}
          >
            <CheckCircle2
              className={`h-5 w-5 shrink-0 ${
                poolWithinBudget
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            />
            <div>
              <div className="text-sm font-semibold">{t.poolActiveTitle}</div>
              <div className="text-xs font-medium tabular-nums opacity-90">
                {formatRupees(ledger.poolRemainingPaise)} ·{' '}
                {t.poolStartingTotal(formatRupees(ledger.poolBudgetPaise))}
              </div>
            </div>
          </div>

          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                poolWithinBudget ? 'bg-[#0d6e5c]' : 'bg-rose-500'
              }`}
              style={{ width: `${Math.max(0, usedPct)}%` }}
            />
          </div>
        </section>

        {/* Travellers & Upfront Contribution to Leader */}
        <section className="rounded-2xl border border-[#e7e5df] bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t.poolTravellersTitle}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {t.poolTravellersSubtitle(
              formatRupees(perMemberUpfrontPaise),
              leaderMember?.name ?? 'Leader'
            )}
          </p>

          <div className="mt-4 space-y-2.5">
            {members.map((m) => {
              const bal = ledger.balances.find((b) => b.memberId === m.id);
              const isLeader = leaderMember?.id === m.id;
              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar member={m} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {m.name}
                        </span>
                        {isLeader && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                            {t.poolLeaderBadge(m.name)}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        {t.pooledLabel}: {formatRupees(bal?.paidPaise ?? perMemberUpfrontPaise)}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                    {t.poolCoveredBadge}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Pending Payment Verification Queue */}
      {pendingSettlements.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 shadow-xs dark:border-amber-800 dark:bg-amber-950/35">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-amber-700 dark:text-amber-400" />
            <h2 className="text-sm font-bold text-amber-950 dark:text-amber-200">
              {t.pendingVerificationsTitle} ({pendingSettlements.length})
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-amber-800/80 dark:text-amber-300/80">
            {t.pendingVerificationsDesc}
          </p>

          <div className="mt-3 space-y-2">
            {pendingSettlements.map((s) => {
              const from = memberMap.get(s.fromMemberId);
              const to = memberMap.get(s.toMemberId);
              return (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3 py-2 dark:border-amber-900 dark:bg-slate-900"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {s.proofImage && (
                      <img
                        src={s.proofImage}
                        alt="Proof"
                        className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 object-cover"
                      />
                    )}
                    <div className="min-w-0 text-xs">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {from?.name} → {to?.name}
                      </div>
                      <div className="font-bold text-amber-700 tabular-nums dark:text-amber-400">
                        {formatRupees(s.amountPaise)} · {s.method}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectProof(s)}
                    className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700"
                  >
                    {t.viewAndVerify}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Who Owes Whom */}
      <section className="rounded-2xl border border-[#e7e5df] bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t.whoOwesWhom}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {viewMode === 'simplified' ? t.simplifiedDesc : t.rawDesc}
            </p>
          </div>

          {ledger.rawTransfers.length > 0 && (
            <div className="inline-flex rounded-xl border border-[#e7e5df] bg-[#f6f5f1] p-0.5 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('simplified')}
                className={`rounded-lg px-2 py-1 transition ${
                  viewMode === 'simplified'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {t.simplifiedTab} ({ledger.simplifiedTransfers.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('raw')}
                className={`rounded-lg px-2 py-1 transition ${
                  viewMode === 'raw'
                    ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {t.rawTab} ({ledger.rawTransfers.length})
              </button>
            </div>
          )}
        </div>

        {transfers.length === 0 ? (
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div>
              <div className="text-sm font-semibold">{t.everyoneSquaredUp}</div>
              <div className="text-xs opacity-80">{t.noPaymentsLeft}</div>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-2.5">
            {transfers.map((tr, idx) => {
              const from = memberMap.get(tr.fromMemberId);
              const to = memberMap.get(tr.toMemberId);
              const involvesViewer =
                viewingMemberId &&
                (tr.fromMemberId === viewingMemberId ||
                  tr.toMemberId === viewingMemberId);

              return (
                <div
                  key={`${tr.fromMemberId}-${tr.toMemberId}-${idx}`}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition ${
                    involvesViewer
                      ? 'border-emerald-400 bg-emerald-50/60 dark:border-emerald-700 dark:bg-emerald-950/40'
                      : 'border-[#e7e5df] bg-[#fbfaf7] dark:border-slate-800 dark:bg-slate-800/60'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Avatar member={from} size="sm" />
                    <div className="min-w-0 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {from?.name ?? 'Member'}
                      </span>
                      <span className="mx-1.5 inline-flex items-center text-slate-400">
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {to?.name ?? 'Member'}
                      </span>
                      {to?.qrImage && (
                        <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
                          {t.qrSavedBadge}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="mr-1 text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                      {formatRupees(tr.amountPaise)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenUpiQr(tr)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0d6e5c] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#095648]"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      <span>{t.payUpi}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSettleTransfer(tr)}
                      className="rounded-lg border border-[#e7e5df] bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {t.settle}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Member Balances */}
      <section className="rounded-2xl border border-[#e7e5df] bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          {t.memberBalances}
        </h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {t.balanceLegend}
        </p>

        <div className="mt-4 space-y-3.5">
          {sortedBalances.map((bal) => {
            const member = memberMap.get(bal.memberId);
            const pct = Math.min(
              100,
              Math.round((Math.abs(bal.netBalancePaise) / maxAbsNet) * 100)
            );
            const isPositive = bal.netBalancePaise > 0;
            const isNegative = bal.netBalancePaise < 0;
            const isViewer = viewingMemberId === bal.memberId;

            return (
              <div
                key={bal.memberId}
                className={`space-y-1.5 rounded-xl p-1.5 transition ${
                  isViewer
                    ? 'bg-emerald-50/70 ring-1 ring-emerald-200 dark:bg-emerald-950/30 dark:ring-emerald-800'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar member={member} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {member?.name ?? 'Unknown'}
                        </span>
                        {member?.qrImage && (
                          <QrCode className="h-3 w-3 text-emerald-600" />
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        {t.paid} {formatRupees(bal.paidPaise)} · {t.share}{' '}
                        {formatRupees(bal.owedPaise)}
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <div
                      className={`text-sm font-bold tabular-nums ${
                        isPositive
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : isNegative
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {isPositive ? '+' : ''}
                      {bal.netBalancePaise === 0
                        ? t.settled
                        : formatRupees(bal.netBalancePaise)}
                    </div>
                    <div className="text-[10px] font-medium text-slate-400">
                      {isPositive ? t.getsBack : isNegative ? t.owes : t.even}
                    </div>
                  </div>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  {bal.netBalancePaise !== 0 && (
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isPositive ? 'bg-emerald-500' : 'bg-rose-500'
                      }`}
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
