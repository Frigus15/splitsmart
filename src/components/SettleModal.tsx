import { useRef, useState } from 'react';
import { ArrowRight, Handshake, ImagePlus, X } from 'lucide-react';
import { useI18n } from '../i18n.tsx';
import { compressImageToDataUrl } from '../utils/image.ts';
import {
  formatRupees,
  formatRupeesInput,
  parseRupeesToPaise,
} from '../../shared/splitEngine.ts';
import type { DebtTransfer, GroupDetail } from '../../shared/types.ts';

const PAYMENT_METHODS = ['UPI', 'GPay', 'PhonePe', 'Paytm', 'Cash', 'Bank Transfer'];

export function SettleModal({
  detail,
  initialTransfer,
  onClose,
  onSave,
}: {
  detail: GroupDetail;
  initialTransfer: DebtTransfer | null;
  onClose: () => void;
  onSave: (payload: {
    fromMemberId: string;
    toMemberId: string;
    amountPaise: number;
    method: string;
    note?: string;
    proofImage?: string;
    date: string;
  }) => Promise<void>;
}) {
  const { t } = useI18n();
  const proofInputRef = useRef<HTMLInputElement | null>(null);
  const { members, ledger } = detail;

  const defaultFrom =
    initialTransfer?.fromMemberId ??
    ledger.simplifiedTransfers[0]?.fromMemberId ??
    members[0]?.id ??
    '';
  const defaultTo =
    initialTransfer?.toMemberId ??
    ledger.simplifiedTransfers[0]?.toMemberId ??
    members[1]?.id ??
    members[0]?.id ??
    '';
  const defaultAmount = initialTransfer
    ? formatRupeesInput(initialTransfer.amountPaise)
    : ledger.simplifiedTransfers[0]
    ? formatRupeesInput(ledger.simplifiedTransfers[0].amountPaise)
    : '';

  const [fromMemberId, setFromMemberId] = useState(defaultFrom);
  const [toMemberId, setToMemberId] = useState(defaultTo);
  const [amountStr, setAmountStr] = useState(defaultAmount);
  const [method, setMethod] = useState('UPI');
  const [note, setNote] = useState('');
  const [proofImage, setProofImage] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const memberMap = new Map(members.map((m) => [m.id, m]));
  const recipient = memberMap.get(toMemberId);

  const handleProofFile = async (file?: File) => {
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 960);
      setProofImage(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load screenshot');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const amountPaise = parseRupeesToPaise(amountStr || '0');
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      setError(t.enterAmountError);
      return;
    }
    if (fromMemberId === toMemberId) {
      setError(t.differentMembersError);
      return;
    }
    setSubmitting(true);
    try {
      await onSave({
        fromMemberId,
        toMemberId,
        amountPaise,
        method,
        note: note.trim(),
        proofImage: proofImage || undefined,
        date,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-[#e7e5df] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#e7e5df] px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <Handshake className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t.recordPayment}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.settleBalanceDesc}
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

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {ledger.simplifiedTransfers.length > 0 && (
            <div>
              <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                {t.quickPick}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ledger.simplifiedTransfers.map((tr, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setFromMemberId(tr.fromMemberId);
                      setToMemberId(tr.toMemberId);
                      setAmountStr(formatRupeesInput(tr.amountPaise));
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-xs font-medium text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                  >
                    <span>{memberMap.get(tr.fromMemberId)?.name}</span>
                    <ArrowRight className="h-3 w-3" />
                    <span>{memberMap.get(tr.toMemberId)?.name}</span>
                    <strong className="ml-1 tabular-nums">
                      {formatRupees(tr.amountPaise)}
                    </strong>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.paidBy}
              </label>
              <select
                value={fromMemberId}
                onChange={(e) => setFromMemberId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2.5 text-sm font-medium focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.paidTo}
              </label>
              <select
                value={toMemberId}
                onChange={(e) => setToMemberId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2.5 text-sm font-medium focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {recipient?.qrImage && (
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-2.5 dark:border-emerald-900 dark:bg-emerald-950/40">
              <img
                src={recipient.qrImage}
                alt={`${recipient.name} QR`}
                className="h-16 w-16 rounded-xl border border-white bg-white object-contain p-0.5"
              />
              <div className="text-xs">
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  {recipient.name} — {t.uploadedQrBadge}
                </div>
                {recipient.upiId && (
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {recipient.upiId}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.amountRupees}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3.5 py-2.5 text-sm font-bold tabular-nums focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t.date}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t.paymentMethod}
            </label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {PAYMENT_METHODS.map((pm) => (
                <button
                  key={pm}
                  type="button"
                  onClick={() => setMethod(pm)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                    method === pm
                      ? 'border-emerald-600 bg-[#0d6e5c] text-white'
                      : 'border-[#e7e5df] bg-[#fbfaf7] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {pm}
                </button>
              ))}
            </div>
          </div>

          {/* Payment Screenshot Upload */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t.uploadProofPrompt}
            </label>
            <input
              ref={proofInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleProofFile(e.target.files?.[0])}
              className="hidden"
            />
            <div
              role="button"
              tabIndex={0}
              onClick={() => proofInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  proofInputRef.current?.click();
                }
              }}
              className="mt-1.5 flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-emerald-300 bg-[#fbfaf7] p-3 text-center hover:bg-emerald-50/40 dark:border-emerald-800 dark:bg-slate-800"
            >
              {proofImage ? (
                <img
                  src={proofImage}
                  alt="Payment screenshot"
                  className="max-h-32 rounded-lg object-contain"
                />
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  <ImagePlus className="h-4 w-4" />
                  {t.uploadProofPrompt}
                </span>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t.noteOptional}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t.noteExamplePlaceholder}
              className="mt-1.5 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3.5 py-2 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[#e7e5df] pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#e7e5df] bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[#0d6e5c] px-5 py-2 text-xs font-semibold text-white hover:bg-[#095648] disabled:opacity-50"
            >
              {submitting
                ? t.saving
                : proofImage
                ? t.savePayment
                : t.markDirectPaid}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
