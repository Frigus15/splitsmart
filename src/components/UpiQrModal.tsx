import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { ExternalLink, ImagePlus, QrCode, Upload, X } from 'lucide-react';
import { useI18n } from '../i18n.tsx';
import { compressImageToDataUrl } from '../utils/image.ts';
import { buildUpiUri, formatRupees } from '../../shared/splitEngine.ts';
import type { DebtTransfer, Member } from '../../shared/types.ts';
import { Avatar } from './Avatar.tsx';

export function UpiQrModal({
  transfer,
  fromMember,
  toMember,
  groupName,
  onClose,
  onSaveUpiId,
  onSubmitProof,
}: {
  transfer: DebtTransfer;
  fromMember?: Member;
  toMember?: Member;
  groupName: string;
  onClose: () => void;
  onSaveUpiId: (memberId: string, upiId: string) => Promise<void>;
  onSubmitProof: (payload: {
    proofImage: string;
    method: string;
    note: string;
  }) => Promise<void>;
}) {
  const { t } = useI18n();
  const proofInputRef = useRef<HTMLInputElement | null>(null);

  const [upiId, setUpiId] = useState(toMember?.upiId ?? '');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [proofImage, setProofImage] = useState('');
  const [method, setMethod] = useState('GPay');
  const [note, setNote] = useState('');
  const [savingUpi, setSavingUpi] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const uploadedQr = toMember?.qrImage ?? '';
  const validUpi = upiId.trim().includes('@');
  const upiUri = validUpi
    ? buildUpiUri({
        pa: upiId.trim(),
        pn: toMember?.name ?? 'Member',
        amountPaise: transfer.amountPaise,
        tn: `${groupName} - splitsmart`,
      })
    : '';

  useEffect(() => {
    if (!upiUri || uploadedQr) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(upiUri, {
      width: 220,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [upiUri, uploadedQr]);

  const handleProofUpload = async (file?: File) => {
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageToDataUrl(file, 960);
      setProofImage(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load screenshot');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-[#e7e5df] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#e7e5df] px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <QrCode className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {t.upiQrTitle}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.scanWithUpiApp}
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

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {/* Payer -> Payee Banner */}
          <div className="flex items-center justify-between rounded-2xl border border-[#e7e5df] bg-[#fbfaf7] px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/60">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Avatar member={fromMember} size="xs" />
              <span>{fromMember?.name}</span>
              <span className="text-slate-400">→</span>
              <Avatar member={toMember} size="xs" />
              <span>{toMember?.name}</span>
            </div>
            <span className="text-base font-extrabold text-emerald-700 tabular-nums dark:text-emerald-400">
              {formatRupees(transfer.amountPaise)}
            </span>
          </div>

          {/* Step 1: Payee's Uploaded QR Screenshot OR Generated UPI QR */}
          <div className="flex flex-col items-center justify-center rounded-2xl border border-[#e7e5df] bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
            {uploadedQr ? (
              <>
                <span className="mb-2 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  {t.uploadedQrBadge}
                </span>
                <img
                  src={uploadedQr}
                  alt={`${toMember?.name ?? 'Payee'} QR Screenshot`}
                  className="max-h-52 rounded-xl border border-slate-100 bg-white object-contain p-1"
                />
                {upiId && (
                  <span className="mt-2 font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {upiId}
                  </span>
                )}
              </>
            ) : qrDataUrl ? (
              <>
                <span className="mb-2 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {t.generatedQrBadge}
                </span>
                <img
                  src={qrDataUrl}
                  alt="UPI Payment QR Code"
                  className="h-44 w-44 rounded-xl border border-slate-100 bg-white p-1"
                />
                <span className="mt-2 font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {upiId.trim()}
                </span>
              </>
            ) : (
              <div className="py-8 text-center text-xs text-slate-400">
                {t.enterUpiToGenerate}
              </div>
            )}

            {upiUri && (
              <a
                href={upiUri}
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {t.openUpiApp}
              </a>
            )}
          </div>

          {/* Optional UPI ID quick save if payee didn't upload a QR screenshot */}
          {!uploadedQr && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {t.recipientUpiLabel} ({toMember?.name})
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="username@okicici"
                  className="min-w-0 flex-1 rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2 font-mono text-xs focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                {toMember && upiId.trim() !== toMember.upiId && validUpi && (
                  <button
                    type="button"
                    disabled={savingUpi}
                    onClick={async () => {
                      setSavingUpi(true);
                      try {
                        await onSaveUpiId(toMember.id, upiId.trim());
                      } finally {
                        setSavingUpi(false);
                      }
                    }}
                    className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800"
                  >
                    {t.saveUpi}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Step 2: Upload Payment Confirmation Screenshot for Verification */}
          <div className="rounded-2xl border border-[#e7e5df] bg-[#fbfaf7] p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
            <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
              {t.uploadProofPrompt}
            </label>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {t.proofRequiredHint}
            </p>

            <input
              ref={proofInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleProofUpload(e.target.files?.[0])}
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
              className="mt-2.5 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-emerald-300 bg-white p-3 text-center transition hover:bg-emerald-50/40 dark:border-emerald-800 dark:bg-slate-900"
            >
              {proofImage ? (
                <img
                  src={proofImage}
                  alt="Payment screenshot"
                  className="max-h-36 rounded-lg object-contain"
                />
              ) : (
                <div className="flex items-center gap-2 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  <ImagePlus className="h-4 w-4" />
                  <span>{t.uploadProofPrompt}</span>
                </div>
              )}
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
              >
                {['GPay', 'PhonePe', 'Paytm', 'UPI', 'Bank Transfer', 'Cash'].map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t.noteExamplePlaceholder}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#e7e5df] bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {t.cancel}
            </button>
            <button
              type="button"
              disabled={submitting || !proofImage}
              onClick={async () => {
                setSubmitting(true);
                setError('');
                try {
                  await onSubmitProof({ proofImage, method, note: note.trim() });
                  onClose();
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : 'Failed to submit proof'
                  );
                } finally {
                  setSubmitting(false);
                }
              }}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0d6e5c] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#095648] disabled:opacity-45"
            >
              <Upload className="h-4 w-4" />
              {submitting ? t.saving : t.submitForVerification}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
