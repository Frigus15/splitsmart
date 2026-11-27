import { useMemo, useRef, useState } from 'react';
import {
  FileText,
  ImagePlus,
  Loader2,
  Plus,
  ScanLine,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api/client.ts';
import { useI18n } from '../i18n.tsx';
import { compressImageToDataUrl, prepareImageForOcr } from '../utils/image.ts';
import {
  computeExpenseSplits,
  formatRupees,
  formatRupeesInput,
  parseBillText,
  parseRupeesToPaise,
} from '../../shared/splitEngine.ts';
import type {
  BillItem,
  ExpenseCategory,
  ExpensePayload,
  Group,
  Member,
} from '../../shared/types.ts';
import { CATEGORY_META } from '../../shared/types.ts';
import { Avatar } from './Avatar.tsx';

interface DraftRow {
  id: string;
  name: string;
  qty: number;
  unitPriceStr: string;
  amountStr: string;
  memberIds: string[];
}

function createSampleBillDataUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 700;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#111827';
  ctx.font = 'bold 30px monospace';
  ctx.fillText('SPICE ROUTE BISTRO', 180, 62);

  ctx.font = '20px monospace';
  ctx.fillText('Indiranagar, Bengaluru', 215, 96);
  ctx.fillText('----------------------------------------------', 55, 128);

  ctx.font = 'bold 20px monospace';
  ctx.fillText('ITEM', 60, 162);
  ctx.fillText('QTY', 365, 162);
  ctx.fillText('PRICE', 455, 162);
  ctx.fillText('AMOUNT', 585, 162);
  ctx.font = '20px monospace';
  ctx.fillText('----------------------------------------------', 55, 186);

  const lines = [
    ['Paneer Tikka Platter', '2', '280.00', '560.00'],
    ['Butter Garlic Naan', '3', '60.00', '180.00'],
    ['Dal Makhani Bowl', '1', '340.00', '340.00'],
    ['Fresh Lime Soda', '3', '90.00', '270.00'],
  ];

  let y = 224;
  ctx.font = '21px monospace';
  for (const [label, qty, price, amt] of lines) {
    ctx.fillText(label, 60, y);
    ctx.fillText(qty, 378, y);
    ctx.fillText(price, 455, y);
    ctx.fillText(amt, 585, y);
    y += 46;
  }

  ctx.fillText('----------------------------------------------', 55, y + 6);
  y += 46;
  ctx.fillText('Subtotal', 60, y);
  ctx.fillText('1350.00', 585, y);
  y += 42;
  ctx.fillText('CGST 2.5%', 60, y);
  ctx.fillText('33.75', 600, y);
  y += 42;
  ctx.fillText('SGST 2.5%', 60, y);
  ctx.fillText('33.75', 600, y);
  y += 42;
  ctx.fillText('Service Charge', 60, y);
  ctx.fillText('82.50', 600, y);
  y += 46;
  ctx.font = 'bold 23px monospace';
  ctx.fillText('Grand Total', 60, y);
  ctx.fillText('1500.00', 585, y);

  return canvas.toDataURL('image/png');
}

export function BillOcrModal({
  group,
  members,
  defaultPayerId,
  poolRemainingPaise,
  onClose,
  onSave,
}: {
  group: Group;
  members: Member[];
  defaultPayerId?: string;
  poolRemainingPaise?: number;
  onClose: () => void;
  onSave: (payload: ExpensePayload) => Promise<void>;
}) {
  const { t } = useI18n();
  const isPoolMode = group.groupMode === 'pool';
  const leaderMember = isPoolMode
    ? members.find((m) => m.id === group.leaderMemberId) ?? members[0]
    : null;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const allMemberIds = useMemo(() => members.map((m) => m.id), [members]);

  const [inputTab, setInputTab] = useState<'image' | 'text'>('image');
  const [imagePreview, setImagePreview] = useState<string>('');
  const [billImage, setBillImage] = useState<string>('');
  const [pastedText, setPastedText] = useState('');
  const [scanning, setScanning] = useState(false);
  const [ocrError, setOcrError] = useState('');
  const [rawText, setRawText] = useState('');
  const [showRawText, setShowRawText] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);

  const [title, setTitle] = useState('Restaurant Bill');
  const [category, setCategory] = useState<ExpenseCategory>('food');
  const [paidByMemberId, setPaidByMemberId] = useState(
    (isPoolMode ? leaderMember?.id : undefined) || defaultPayerId || members[0]?.id || ''
  );
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState<DraftRow[]>([
    {
      id: 'row-1',
      name: '',
      qty: 1,
      unitPriceStr: '',
      amountStr: '',
      memberIds: allMemberIds,
    },
  ]);
  const [taxStr, setTaxStr] = useState('0');
  const [tipStr, setTipStr] = useState('0');
  const [discountStr, setDiscountStr] = useState('0');
  const [saving, setSaving] = useState(false);

  const applyParsedResult = (res: {
    rawText: string;
    titleSuggestion: string;
    items: Array<{
      name: string;
      qty: number;
      unitPricePaise?: number;
      amountPaise: number;
    }>;
    taxPaise: number;
    tipPaise: number;
    discountPaise: number;
  }) => {
    setRawText(res.rawText);
    setHasScanned(true);
    if (res.titleSuggestion) setTitle(res.titleSuggestion);
    if (res.items.length > 0) {
      setRows(
        res.items.map((it, idx) => {
          const qty = Math.max(1, it.qty || 1);
          const unitPaise =
            it.unitPricePaise && it.unitPricePaise > 0
              ? it.unitPricePaise
              : Math.round(it.amountPaise / qty);
          return {
            id: `ocr-${Date.now()}-${idx}`,
            name: it.name,
            qty,
            unitPriceStr: formatRupeesInput(unitPaise),
            amountStr: formatRupeesInput(it.amountPaise),
            memberIds: allMemberIds,
          };
        })
      );
      setOcrError('');
    } else {
      setOcrError(t.noItemsDetected);
      if (res.rawText.trim()) setShowRawText(true);
    }
    setTaxStr(formatRupeesInput(res.taxPaise));
    setTipStr(formatRupeesInput(res.tipPaise));
    setDiscountStr(formatRupeesInput(res.discountPaise));
  };

  const runOcrOnDataUrl = async (dataUrl: string) => {
    setImagePreview(dataUrl);
    setScanning(true);
    setOcrError('');
    try {
      const res = await api.scanBillOcr(dataUrl);
      applyParsedResult(res);
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'OCR scan failed');
    } finally {
      setScanning(false);
    }
  };

  const handleFile = async (file?: File) => {
    if (!file) return;
    setScanning(true);
    setOcrError('');
    try {
      const [preparedDataUrl, compressedBill] = await Promise.all([
        prepareImageForOcr(file),
        compressImageToDataUrl(file, 960),
      ]);
      setBillImage(compressedBill);
      await runOcrOnDataUrl(preparedDataUrl);
    } catch (err) {
      setScanning(false);
      setOcrError(err instanceof Error ? err.message : 'Could not read uploaded image');
    }
  };

  const buildPayload = (): ExpensePayload => {
    const items: BillItem[] = rows
      .filter((r) => r.name.trim() || parseRupeesToPaise(r.amountStr || '0') > 0)
      .map((r, idx) => {
        const qty = Math.max(1, Math.round(Number(r.qty) || 1));
        const amountPaise = parseRupeesToPaise(r.amountStr || '0');
        const unitPricePaise =
          parseRupeesToPaise(r.unitPriceStr || '0') ||
          Math.round(amountPaise / qty);
        return {
          id: r.id || `item-${idx + 1}`,
          name: r.name.trim() || `Item ${idx + 1}`,
          qty,
          unitPricePaise,
          amountPaise,
          memberIds: isPoolMode ? allMemberIds : r.memberIds,
        };
      });
    const taxPaise = parseRupeesToPaise(taxStr || '0') || 0;
    const tipPaise = parseRupeesToPaise(tipStr || '0') || 0;
    const discountPaise = parseRupeesToPaise(discountStr || '0') || 0;
    const subtotalPaise = items.reduce(
      (sum, it) => sum + (Number.isFinite(it.amountPaise) ? it.amountPaise : 0),
      0
    );

    return {
      title: title.trim() || 'Uploaded Bill',
      category,
      amountPaise: subtotalPaise + taxPaise + tipPaise - discountPaise,
      paidByMemberId: isPoolMode ? leaderMember?.id ?? paidByMemberId : paidByMemberId,
      splitMode: 'bill',
      billImage: billImage || undefined,
      date,
      items,
      taxPaise,
      tipPaise,
      discountPaise,
      participants: [],
    };
  };

  const preview = (() => {
    try {
      const payload = buildPayload();
      const computed = computeExpenseSplits(payload, new Set(allMemberIds));
      return { ok: true as const, computed };
    } catch (err) {
      return {
        ok: false as const,
        message: err instanceof Error ? err.message : 'Check bill items',
      };
    }
  })();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOcrError('');
    setSaving(true);
    try {
      await onSave(buildPayload());
      onClose();
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'Could not save bill');
    } finally {
      setSaving(false);
    }
  };

  const updateRowField = (idx: number, patch: Partial<(typeof rows)[number]>) => {
    const next = [...rows];
    next[idx] = { ...rows[idx], ...patch };
    setRows(next);
  };

  const updateRowQty = (idx: number, rawVal: string) => {
    const row = rows[idx];
    const nextQty = Math.max(1, Number(rawVal) || 1);
    const unitPaise = parseRupeesToPaise(row.unitPriceStr || '0');
    const curAmtPaise = parseRupeesToPaise(row.amountStr || '0');
    if (Number.isFinite(unitPaise) && unitPaise > 0) {
      updateRowField(idx, { qty: nextQty, amountStr: formatRupeesInput(nextQty * unitPaise) });
    } else if (Number.isFinite(curAmtPaise) && curAmtPaise > 0) {
      updateRowField(idx, {
        qty: nextQty,
        unitPriceStr: formatRupeesInput(Math.round(curAmtPaise / nextQty)),
      });
    } else {
      updateRowField(idx, { qty: nextQty });
    }
  };

  const updateRowUnitPrice = (idx: number, priceStr: string) => {
    const row = rows[idx];
    const pricePaise = parseRupeesToPaise(priceStr || '0');
    updateRowField(idx, {
      unitPriceStr: priceStr,
      amountStr:
        Number.isFinite(pricePaise) && pricePaise > 0
          ? formatRupeesInput(row.qty * pricePaise)
          : priceStr === ''
          ? ''
          : row.amountStr,
    });
  };

  const updateRowAmount = (idx: number, amtStr: string) => {
    const row = rows[idx];
    const amtPaise = parseRupeesToPaise(amtStr || '0');
    updateRowField(idx, {
      amountStr: amtStr,
      unitPriceStr:
        Number.isFinite(amtPaise) && amtPaise > 0
          ? formatRupeesInput(Math.round(amtPaise / Math.max(1, row.qty)))
          : amtStr === ''
          ? ''
          : row.unitPriceStr,
    });
  };

  const toggleRowMember = (idx: number, memberId: string) => {
    const row = rows[idx];
    const active = row.memberIds.includes(memberId);
    updateRowField(idx, {
      memberIds: active
        ? row.memberIds.filter((id) => id !== memberId)
        : [...row.memberIds, memberId],
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-2.5 backdrop-blur-xs sm:p-5">
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-[#e7e5df] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#e7e5df] px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
              <ScanLine className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t.ocrModalTitle}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {group.emoji} {group.name} · {t.ocrModalSubtitle}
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
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            {/* Left: Image OCR or Text Paste */}
            <div className="md:col-span-5">
              <div className="mb-2 grid grid-cols-2 gap-1 rounded-xl border border-[#e7e5df] bg-[#f6f5f1] p-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setInputTab('image')}
                  className={`rounded-lg py-1.5 transition ${
                    inputTab === 'image'
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {t.tabUploadImage}
                </button>
                <button
                  type="button"
                  onClick={() => setInputTab('text')}
                  className={`rounded-lg py-1.5 transition ${
                    inputTab === 'text'
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {t.tabPasteText}
                </button>
              </div>

              {inputTab === 'image' ? (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.currentTarget.value = '';
                      void handleFile(file);
                    }}
                    className="hidden"
                  />
                  <div
                    role="button"
                    tabIndex={0}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleFile(e.dataTransfer.files?.[0]);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    className="flex min-h-[155px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-emerald-300 bg-[#fbfaf7] p-4 text-center transition hover:bg-emerald-50/40 dark:border-emerald-800 dark:bg-slate-800/50"
                  >
                    {scanning ? (
                      <div className="flex flex-col items-center gap-2 text-emerald-800 dark:text-emerald-300">
                        <Loader2 className="h-7 w-7 animate-spin" />
                        <span className="text-xs font-semibold">{t.scanningBill}</span>
                      </div>
                    ) : imagePreview ? (
                      <img
                        src={imagePreview}
                        alt="Uploaded bill preview"
                        className="max-h-40 rounded-xl object-contain shadow-xs"
                      />
                    ) : (
                      <>
                        <ImagePlus className="h-8 w-8 text-emerald-700 dark:text-emerald-400" />
                        <p className="mt-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                          {t.uploadBillPrompt}
                        </p>
                      </>
                    )}
                  </div>
                </>
              ) : (
                <div className="space-y-2">
                  <textarea
                    rows={5}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder={t.pasteBillPlaceholder}
                    className="w-full rounded-2xl border border-[#e7e5df] bg-[#fbfaf7] p-3 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const parsed = parseBillText(pastedText);
                      applyParsedResult({ rawText: pastedText, ...parsed });
                    }}
                    disabled={!pastedText.trim()}
                    className="w-full rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-emerald-700"
                  >
                    {t.parseTextBtn}
                  </button>
                </div>
              )}

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={scanning}
                  onClick={() => {
                    setInputTab('image');
                    const sampleDataUrl = createSampleBillDataUrl();
                    setBillImage(sampleDataUrl);
                    void runOcrOnDataUrl(sampleDataUrl);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {t.trySampleBill}
                </button>

                {rawText && (
                  <button
                    type="button"
                    onClick={() => setShowRawText(!showRawText)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    {showRawText ? t.hideRawOcr : t.showRawOcr}
                  </button>
                )}
              </div>

              {showRawText && rawText && (
                <pre className="mt-2 max-h-32 overflow-y-auto rounded-xl border border-[#e7e5df] bg-slate-50 p-2.5 font-mono text-[11px] whitespace-pre-wrap text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {rawText}
                </pre>
              )}
            </div>

            {/* Right: Bill Metadata + Tax / Tip / Discount */}
            <div className="space-y-3 md:col-span-7">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t.billTitleLabel}
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2 text-sm font-medium focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isPoolMode ? t.poolDeductedLabel : t.paidBy}
                  </label>
                  {isPoolMode ? (
                    <div className="mt-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                      {t.poolPaidByLabel(leaderMember?.name ?? 'Leader')}
                    </div>
                  ) : (
                    <select
                      value={paidByMemberId}
                      onChange={(e) => setPaidByMemberId(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-2.5 py-2 text-xs font-semibold focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t.category}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-2.5 py-2 text-xs font-semibold focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    {(Object.keys(CATEGORY_META) as ExpenseCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {t.categories[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t.date}
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-2.5 py-2 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    {t.taxGstLabel}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={taxStr}
                    onChange={(e) => setTaxStr(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2 text-xs font-semibold tabular-nums focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    {t.tipServiceLabel}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={tipStr}
                    onChange={(e) => setTipStr(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2 text-xs font-semibold tabular-nums focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    {t.discountLabel}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={discountStr}
                    onChange={(e) => setDiscountStr(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7e5df] bg-[#fbfaf7] px-3 py-2 text-xs font-semibold tabular-nums focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Expenditure Table */}
          <div className="mt-5 rounded-2xl border border-[#e7e5df] bg-[#fbfaf7] p-4 dark:border-slate-800 dark:bg-slate-800/50">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold tracking-wide text-slate-800 uppercase dark:text-slate-200">
                {t.expenditureTable} ({rows.length})
              </h3>
              <button
                type="button"
                onClick={() =>
                  setRows([
                    ...rows,
                    {
                      id: `row-${Date.now()}`,
                      name: '',
                      qty: 1,
                      unitPriceStr: '',
                      amountStr: '',
                      memberIds: allMemberIds,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-700"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.addRow}
              </button>
            </div>

            {/* Mobile stacked cards (zero horizontal scroll) */}
            <div className="space-y-2.5 md:hidden">
              {rows.map((row, idx) => (
                <div
                  key={row.id}
                  className="space-y-2.5 rounded-xl border border-[#e7e5df] bg-white p-3 dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-400 tabular-nums">
                      #{idx + 1}
                    </span>
                    <input
                      type="text"
                      value={row.name}
                      onChange={(e) => updateRowField(idx, { name: e.target.value })}
                      placeholder={`Item ${idx + 1}`}
                      className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 uppercase">
                        {t.qtyCol}
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={row.qty}
                        onChange={(e) => updateRowQty(idx, e.target.value)}
                        className="mt-0.5 w-full rounded-lg border border-slate-200 px-1.5 py-1.5 text-center text-xs font-semibold tabular-nums focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 uppercase">
                        {t.priceCol}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={row.unitPriceStr}
                        onChange={(e) => updateRowUnitPrice(idx, e.target.value)}
                        placeholder="0.00"
                        className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-right text-xs font-medium tabular-nums focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 uppercase">
                        {t.amountCol}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={row.amountStr}
                        onChange={(e) => updateRowAmount(idx, e.target.value)}
                        placeholder="0.00"
                        className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-right text-xs font-bold tabular-nums focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  </div>

                  {!isPoolMode && (
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      {members.map((m) => {
                        const active = row.memberIds.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => toggleRowMember(idx, m.id)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                              active
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200'
                                : 'border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-800'
                            }`}
                          >
                            <Avatar member={m} size="xs" />
                            {m.name}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => updateRowField(idx, { memberIds: allMemberIds })}
                        className="ml-0.5 text-[10px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        {t.all}
                      </button>
                    </div>
                  )}
                </div>
              ))}

              <div className="flex items-center justify-between rounded-xl border border-[#e7e5df] bg-white px-3 py-2.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                <span>{t.grandTotalLabel}</span>
                <span className="text-sm tabular-nums">
                  {preview.ok ? formatRupees(preview.computed.amountPaise) : formatRupees(0)}
                </span>
              </div>
            </div>

            {/* Desktop aligned table */}
            <div className="hidden overflow-hidden rounded-xl border border-[#e7e5df] bg-white md:block dark:border-slate-700 dark:bg-slate-900">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#e7e5df] bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5">#</th>
                    <th className="px-3 py-2.5">{t.itemCol}</th>
                    <th className="w-16 px-2 py-2.5 text-center">{t.qtyCol}</th>
                    <th className="w-24 px-2 py-2.5 text-right">{t.priceCol}</th>
                    <th className="w-28 px-2 py-2.5 text-right">{t.amountCol}</th>
                    {!isPoolMode && <th className="px-3 py-2.5">{t.splitWithCol}</th>}
                    <th className="w-10 px-2 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rows.map((row, idx) => (
                    <tr key={row.id} className="align-middle">
                      <td className="px-3 py-2 font-medium text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="text"
                          value={row.name}
                          onChange={(e) => updateRowField(idx, { name: e.target.value })}
                          placeholder={`Item ${idx + 1}`}
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          min="1"
                          value={row.qty}
                          onChange={(e) => updateRowQty(idx, e.target.value)}
                          className="w-14 rounded-lg border border-slate-200 px-1.5 py-1.5 text-center text-xs font-semibold tabular-nums focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.unitPriceStr}
                          onChange={(e) => updateRowUnitPrice(idx, e.target.value)}
                          placeholder="0.00"
                          className="w-22 rounded-lg border border-slate-200 px-2 py-1.5 text-right text-xs font-medium tabular-nums focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.amountStr}
                          onChange={(e) => updateRowAmount(idx, e.target.value)}
                          placeholder="0.00"
                          className="w-24 rounded-lg border border-slate-200 px-2 py-1.5 text-right text-xs font-bold tabular-nums focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                        />
                      </td>
                      {!isPoolMode && (
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap items-center gap-1">
                            {members.map((m) => {
                              const active = row.memberIds.includes(m.id);
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => toggleRowMember(idx, m.id)}
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                                    active
                                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200'
                                      : 'border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-800'
                                  }`}
                                >
                                  <Avatar member={m} size="xs" />
                                  {m.name}
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() => updateRowField(idx, { memberIds: allMemberIds })}
                              className="ml-0.5 text-[10px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                            >
                              {t.all}
                            </button>
                          </div>
                        </td>
                      )}
                      <td className="px-2 py-2 text-right">
                        {rows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-[#e7e5df] bg-slate-50 font-bold text-slate-900 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-100">
                  <tr>
                    <td colSpan={4} className="px-3 py-2.5 text-right text-xs">
                      {t.grandTotalLabel}
                    </td>
                    <td className="px-2 py-2.5 text-right text-sm tabular-nums">
                      {preview.ok
                        ? formatRupees(preview.computed.amountPaise)
                        : formatRupees(0)}
                    </td>
                    <td colSpan={isPoolMode ? 1 : 2} />
                  </tr>
                </tfoot>
              </table>
            </div>

            {!isPoolMode && preview.ok && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-white p-3 dark:border-emerald-900 dark:bg-slate-900">
                <div className="mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {t.perPersonBreakdown}
                </div>
                <div className="flex flex-wrap gap-2">
                  {preview.computed.splits.map((s) => {
                    const m = members.find((mem) => mem.id === s.memberId);
                    return (
                      <span
                        key={s.memberId}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 tabular-nums dark:bg-emerald-950 dark:text-emerald-200"
                      >
                        {m?.name}: {formatRupees(s.amountPaise)}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {(ocrError || (!preview.ok && hasScanned)) && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
              {ocrError || (!preview.ok ? preview.message : '')}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-[#e7e5df] pt-4 dark:border-slate-800">
            {isPoolMode && preview.ok && poolRemainingPaise !== undefined && (
              <span className="mr-auto text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                {t.poolAfterDeduction(
                  formatRupees(poolRemainingPaise - preview.computed.amountPaise)
                )}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#e7e5df] bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={saving || scanning || !preview.ok}
              className="rounded-xl bg-[#0d6e5c] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#095648] disabled:opacity-45"
            >
              {saving ? t.saving : isPoolMode ? t.deductExpense : t.saveExpenditure}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
