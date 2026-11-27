import { useState } from 'react';
import { CheckCircle2, ShieldAlert, ShieldCheck, X, XCircle } from 'lucide-react';
import { useI18n } from '../i18n.tsx';
import { formatRupees } from '../../shared/splitEngine.ts';
import type { Member, Settlement, User } from '../../shared/types.ts';
import { Avatar } from './Avatar.tsx';

export function VerifyProofModal({
  settlement,
  fromMember,
  toMember,
  currentUser,
  onClose,
  onVerify,
  onReject,
}: {
  settlement: Settlement;
  fromMember?: Member;
  toMember?: Member;
  currentUser: User | null;
  onClose: () => void;
  onVerify: (settlementId: string) => Promise<void>;
  onReject: (settlementId: string, reason?: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const canVerify =
    !currentUser ||
    !toMember?.userId ||
    toMember.userId === currentUser.id;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-[#e7e5df] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#e7e5df] px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {t.proofScreenshotLabel}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {settlement.date} · {settlement.method}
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

        <div className="space-y-4 px-6 py-5">
          <div className="flex items-center justify-between rounded-2xl border border-[#e7e5df] bg-[#fbfaf7] px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/60">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Avatar member={fromMember} size="xs" />
              <span>{fromMember?.name}</span>
              <span className="text-slate-400">→</span>
              <Avatar member={toMember} size="xs" />
              <span>{toMember?.name}</span>
            </div>
            <span className="text-base font-extrabold text-emerald-700 tabular-nums dark:text-emerald-400">
              {formatRupees(settlement.amountPaise)}
            </span>
          </div>

          {settlement.note && (
            <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {settlement.note}
            </div>
          )}

          {settlement.proofImage ? (
            <div className="overflow-hidden rounded-2xl border border-[#e7e5df] bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
              <img
                src={settlement.proofImage}
                alt="Payment screenshot proof"
                className="max-h-72 w-full rounded-xl object-contain"
              />
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-400">
              No screenshot attached
            </div>
          )}

          {settlement.status === 'pending' && (
            <>
              {!canVerify ? (
                <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>{t.waitingForPayee(toMember?.name ?? 'Payee')}</span>
                </div>
              ) : (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={t.rejectReasonPlaceholder}
                    className="w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />

                  {error && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                      {error}
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setError('');
                        try {
                          await onReject(settlement.id, reason);
                          onClose();
                        } catch (err) {
                          setError(
                            err instanceof Error ? err.message : 'Reject failed'
                          );
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300"
                    >
                      <XCircle className="h-4 w-4" />
                      {t.rejectProofBtn}
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setError('');
                        try {
                          await onVerify(settlement.id);
                          onClose();
                        } catch (err) {
                          setError(
                            err instanceof Error ? err.message : 'Verification failed'
                          );
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0d6e5c] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#095648] disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {t.verifyConfirmBtn}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
