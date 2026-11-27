import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { createWorker, PSM } from 'tesseract.js';
import type { Block, Worker } from 'tesseract.js';
import { parseBillText } from '../shared/splitEngine.ts';
import type { OcrBillResult } from '../shared/types.ts';

const runtimeRequire =
  typeof require === 'function' ? require : createRequire(import.meta.url);

let engDataCache: {
  code: string;
  gzip: boolean;
  langPath: string;
} | null = null;

function getEngData() {
  if (!engDataCache) {
    engDataCache = runtimeRequire('@tesseract.js-data/eng') as {
      code: string;
      gzip: boolean;
      langPath: string;
    };
  }
  return engDataCache;
}

let workerPromise: Promise<Worker> | null = null;
let ocrQueue: Promise<unknown> = Promise.resolve();

interface WordBox {
  text: string;
  x0: number;
  x1: number;
  midX: number;
  midY: number;
  height: number;
}

interface TextRow {
  midY: number;
  words: WordBox[];
}

type ColumnKind = 'item' | 'qty' | 'price' | 'amount';

async function getOcrWorker(): Promise<Worker> {
  if (!workerPromise) {
    const engData = getEngData();
    workerPromise = createWorker(engData.code, 1, {
      langPath: engData.langPath,
      gzip: engData.gzip,
      cachePath: path.join(os.tmpdir(), 'splitsmart-tessdata'),
    }).catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

export async function shutdownOcrWorker(): Promise<void> {
  if (!workerPromise) return;
  try {
    const worker = await workerPromise;
    await worker.terminate();
  } finally {
    workerPromise = null;
  }
}

function groupBlocksIntoRows(blocks: Block[] | null | undefined): TextRow[] {
  if (!blocks || blocks.length === 0) return [];

  const words: WordBox[] = [];
  for (const block of blocks) {
    for (const para of block.paragraphs ?? []) {
      for (const line of para.lines ?? []) {
        for (const wd of line.words ?? []) {
          const text = (wd.text ?? '').trim();
          if (!text || !wd.bbox) continue;
          const h = Math.max(1, wd.bbox.y1 - wd.bbox.y0);
          words.push({
            text,
            x0: wd.bbox.x0,
            x1: wd.bbox.x1,
            midX: (wd.bbox.x0 + wd.bbox.x1) / 2,
            midY: (wd.bbox.y0 + wd.bbox.y1) / 2,
            height: h,
          });
        }
      }
    }
  }

  if (words.length === 0) return [];

  const heights = words.map((w) => w.height).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)] || 14;
  const rowTolerance = Math.max(8, medianH * 0.6);

  words.sort((a, b) => a.midY - b.midY || a.x0 - b.x0);

  const rows: TextRow[] = [];
  for (const wd of words) {
    let bestRow: TextRow | null = null;
    let bestDist = Infinity;
    for (let i = rows.length - 1; i >= Math.max(0, rows.length - 8); i--) {
      const dist = Math.abs(wd.midY - rows[i].midY);
      if (dist <= rowTolerance && dist < bestDist) {
        bestDist = dist;
        bestRow = rows[i];
      }
    }
    if (bestRow) {
      bestRow.words.push(wd);
      bestRow.midY =
        bestRow.words.reduce((s, item) => s + item.midY, 0) / bestRow.words.length;
    } else {
      rows.push({ midY: wd.midY, words: [wd] });
    }
  }

  rows.sort((a, b) => a.midY - b.midY);
  for (const r of rows) {
    r.words.sort((a, b) => a.x0 - b.x0);
  }
  return rows;
}

function classifyHeaderWord(token: string): ColumnKind | null {
  const clean = token
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/[^a-z]/g, '');
  if (!clean) return null;
  if (/^(item|items|ltem|ltems|particulars|description|desc|dish|menu|product|food|name)s?$/.test(clean)) {
    return 'item';
  }
  if (/^(qty|qtv|oty|qnty|quantity|nos|units|pcs)$/.test(clean)) {
    return 'qty';
  }
  if (/^(price|frice|phice|prlce|rate|bate|mrp|cost|unitprice|unitrate)$/.test(clean)) {
    return 'price';
  }
  if (/^(amount|amt|amnt|amalt|total|value|netamt|linetotal)$/.test(clean)) {
    return 'amount';
  }
  return null;
}

function reconstructTextsFromRows(rows: TextRow[]): string[] {
  if (rows.length === 0) return [];
  const plainLines = rows.map((r) => r.words.map((w) => w.text).join(' '));
  const plainText = plainLines.join('\n');

  // Detect an explicit column header row (Item / Qty / Price / Amount) and map rows spatially by X coordinate
  let headerRowIdx = -1;
  let detectedCols: Array<{ kind: ColumnKind; x: number }> = [];

  for (let idx = 0; idx < rows.length; idx++) {
    const candidates: Array<{ kind: ColumnKind; x: number }> = [];
    const seen = new Set<ColumnKind>();
    const rowWords = rows[idx].words;

    for (let wi = 0; wi < rowWords.length; wi++) {
      const wd = rowWords[wi];
      const nextWd = rowWords[wi + 1];
      const combined = nextWd
        ? classifyHeaderWord(`${wd.text}${nextWd.text}`)
        : null;
      if (combined && !seen.has(combined)) {
        seen.add(combined);
        candidates.push({ kind: combined, x: (wd.midX + nextWd.midX) / 2 });
        wi += 1;
        continue;
      }
      const single = classifyHeaderWord(wd.text);
      if (single && !seen.has(single)) {
        seen.add(single);
        candidates.push({ kind: single, x: wd.midX });
      }
    }

    if (
      seen.has('item') &&
      (seen.has('qty') || seen.has('price') || seen.has('amount')) &&
      candidates.length >= 2
    ) {
      headerRowIdx = idx;
      detectedCols = candidates.sort((a, b) => a.x - b.x);
      break;
    }
  }

  if (headerRowIdx < 0 || detectedCols.length < 2) {
    return [plainText];
  }

  const boundaries: number[] = [];
  for (let i = 0; i < detectedCols.length - 1; i++) {
    boundaries.push((detectedCols[i].x + detectedCols[i + 1].x) / 2);
  }

  const footerRe =
    /\b(sub\s*-?\s*total|subtotal|cgst|sgst|igst|utgst|gst|vat|tax|cess|service\s*(charge|fee)|tip|discount|coupon|promo|grand\s*total|net\s*(amount|payable|total)|total\s*(payable|amount|bill)|amount\s*payable|round\s*off|thank\s*you)\b|^(?:s\.?c\.?|5c|sc|s\/c)\b|\b\d{1,2}\s*[xX*]\s*\d+(?:[.,]\d{1,2})?\s*=\s*\d+/i;
  const numericTokenRe = /^[₹?*~•=+-]*(?:Rs\.?|INR|Re\.?)?\s*[0-9][0-9.,]*(?:\/-|\*)?$/i;

  const firstNumericColIdx = detectedCols.findIndex((c) => c.kind !== 'item');
  const firstNumericColBoundary =
    firstNumericColIdx > 0 ? boundaries[firstNumericColIdx - 1] : boundaries[0];
  const qtyColIdx = detectedCols.findIndex((c) => c.kind === 'qty');
  const qtyColX = qtyColIdx >= 0 ? detectedCols[qtyColIdx].x : Infinity;
  const amountColIdx = detectedCols.findIndex((c) => c.kind === 'amount');
  const amountColX = amountColIdx >= 0 ? detectedCols[amountColIdx].x : Infinity;

  const medianH =
    rows[headerRowIdx]?.words[0]?.height ?? 14;

  const spatialLines: string[] = [];
  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const rawLine = plainLines[rIdx];
    if (rIdx < headerRowIdx) {
      spatialLines.push(rawLine);
      continue;
    }
    if (rIdx === headerRowIdx) {
      const canonicalHeaders: ColumnKind[] = ['item', 'qty', 'price', 'amount'];
      const activeKinds = canonicalHeaders.filter((k) =>
        detectedCols.some((c) => c.kind === k)
      );
      spatialLines.push(activeKinds.map((k) => k.toUpperCase()).join(' '));
      continue;
    }
    if (footerRe.test(rawLine)) {
      spatialLines.push(rawLine);
      continue;
    }

    const buckets: Record<ColumnKind, WordBox[]> = {
      item: [],
      qty: [],
      price: [],
      amount: [],
    };

    for (const wd of rows[rIdx].words) {
      // Drop isolated far-right background edge noise past the Amount column
      if (
        amountColIdx >= 0 &&
        wd.x0 > amountColX + Math.max(90, medianH * 5) &&
        /^\d{1,2}$/.test(wd.text)
      ) {
        continue;
      }

      let colIdx = 0;
      while (colIdx < boundaries.length && wd.midX >= boundaries[colIdx]) {
        colIdx += 1;
      }
      const targetKind = detectedCols[colIdx].kind;

      // Keep alphabetic dish description words inside the Item column even if long dish names extend toward Qty
      if (
        targetKind !== 'item' &&
        !numericTokenRe.test(wd.text) &&
        !/^(?:₹|Rs\.?|INR|Re\.?)$/i.test(wd.text) &&
        wd.x0 < firstNumericColBoundary + 40
      ) {
        buckets.item.push(wd);
        continue;
      }

      buckets[targetKind].push(wd);
    }

    const pickPrimaryNumeric = (tokens: WordBox[]): string => {
      const cleanTokens = tokens
        .map((w) => w.text)
        .filter((tk) => !/^(?:₹|Rs\.?|INR|Re\.?|[?*~•])$/i.test(tk));
      const decimalTok = cleanTokens.find((tk) => /[0-9]+[.,][0-9]{2}$/.test(tk));
      return decimalTok ?? cleanTokens.join(' ').trim();
    };

    const priceStr = pickPrimaryNumeric(buckets.price);
    const amtStr = pickPrimaryNumeric(buckets.amount);
    const priceNum = Number(priceStr.replace(/[^0-9.]/g, '')) || 0;
    const amtNum = Number(amtStr.replace(/[^0-9.]/g, '')) || 0;

    // Pick the real Qty word (by qty * price == amount, or closest to Qty column X) and keep spilled pack-sizes like "500" inside Item
    let chosenQtyWord: WordBox | null = null;
    const qtyCandidates = buckets.qty.filter((w) => /^\d{1,3}$/.test(w.text));
    if (qtyCandidates.length === 1) {
      chosenQtyWord = qtyCandidates[0];
    } else if (qtyCandidates.length > 1) {
      if (priceNum > 0 && amtNum > 0) {
        chosenQtyWord =
          qtyCandidates.find(
            (w) => Math.abs(Number(w.text) * priceNum - amtNum) <= Math.max(2, amtNum * 0.05)
          ) ?? null;
      }
      if (!chosenQtyWord && qtyColIdx >= 0) {
        chosenQtyWord = qtyCandidates.reduce((best, curr) =>
          Math.abs(curr.midX - qtyColX) < Math.abs(best.midX - qtyColX) ? curr : best
        );
      }
    }

    for (const wd of buckets.qty) {
      if (chosenQtyWord && wd === chosenQtyWord) continue;
      if (wd.midX < (chosenQtyWord ? chosenQtyWord.midX : qtyColX)) {
        buckets.item.push(wd);
      }
    }
    buckets.item.sort((a, b) => a.x0 - b.x0);

    const itemStr = buckets.item.map((w) => w.text).join(' ').trim();
    const qtyStr = chosenQtyWord ? chosenQtyWord.text : '';

    if (!itemStr || (!amtStr && !priceStr)) {
      spatialLines.push(rawLine);
      continue;
    }

    const canonicalOrder = (['item', 'qty', 'price', 'amount'] as ColumnKind[])
      .filter((k) => detectedCols.some((c) => c.kind === k))
      .map((k) => {
        if (k === 'item') return itemStr;
        if (k === 'qty') return qtyStr || '1';
        if (k === 'price') return priceStr;
        return amtStr;
      })
      .filter(Boolean);

    spatialLines.push(canonicalOrder.join(' '));
  }

  return [spatialLines.join('\n'), plainText];
}

function chooseBestParse(candidates: string[]): OcrBillResult {
  let best: OcrBillResult = {
    rawText: candidates[0] ?? '',
    titleSuggestion: 'Uploaded Bill',
    items: [],
    taxPaise: 0,
    tipPaise: 0,
    discountPaise: 0,
    totalPaise: 0,
  };

  for (const rawText of candidates) {
    if (!rawText || !rawText.trim()) continue;
    const parsed = parseBillText(rawText);
    const hasDistinctUnitPrices = parsed.items.filter(
      (it) => it.qty > 1 && it.unitPricePaise > 0 && it.unitPricePaise !== it.amountPaise
    ).length;
    const itemsSum = parsed.items.reduce((s, it) => s + it.amountPaise, 0);
    const balancedTotalBonus =
      parsed.items.length > 0 &&
      parsed.totalPaise > 0 &&
      itemsSum + parsed.taxPaise + parsed.tipPaise - parsed.discountPaise === parsed.totalPaise
        ? 5
        : 0;
    const score =
      parsed.items.length * 10 +
      hasDistinctUnitPrices * 2 +
      balancedTotalBonus +
      (parsed.taxPaise > 0 ? 2 : 0) +
      (parsed.tipPaise > 0 ? 2 : 0);
    const bestHasDistinct = best.items.filter(
      (it) => it.qty > 1 && it.unitPricePaise > 0 && it.unitPricePaise !== it.amountPaise
    ).length;
    const bestItemsSum = best.items.reduce((s, it) => s + it.amountPaise, 0);
    const bestBalancedBonus =
      best.items.length > 0 &&
      best.totalPaise > 0 &&
      bestItemsSum + best.taxPaise + best.tipPaise - best.discountPaise === best.totalPaise
        ? 5
        : 0;
    const bestScore =
      best.items.length * 10 +
      bestHasDistinct * 2 +
      bestBalancedBonus +
      (best.taxPaise > 0 ? 2 : 0) +
      (best.tipPaise > 0 ? 2 : 0);
    if (score > bestScore || (!best.rawText.trim() && rawText.trim())) {
      best = { rawText, ...parsed };
    }
  }
  return best;
}

async function runOcrPass(
  worker: Worker,
  buffer: Buffer,
  psm: PSM
): Promise<OcrBillResult> {
  await worker.setParameters({
    tessedit_pageseg_mode: psm,
    preserve_interword_spaces: '1',
  });
  const { data } = await worker.recognize(buffer, {}, { text: true, blocks: true });
  const rows = groupBlocksIntoRows(data.blocks);
  const candidates = [...reconstructTextsFromRows(rows), data.text ?? ''];
  return chooseBestParse(candidates);
}

export async function extractBillFromBase64(imageBase64: string): Promise<OcrBillResult> {
  const cleaned = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  if (!cleaned) {
    throw new Error('No bill image data provided.');
  }

  const buffer = Buffer.from(cleaned, 'base64');
  if (buffer.length === 0) {
    throw new Error('Invalid image encoding.');
  }

  const task = ocrQueue.then(async () => {
    const worker = await getOcrWorker();

    // Pass 1: Treat receipt as a cohesive block so table columns stay aligned horizontally
    let best = await runOcrPass(worker, buffer, PSM.SINGLE_BLOCK);
    if (best.items.length > 0) return best;

    // Pass 2 fallback: Auto layout segmentation for noisy/skewed photos or receipts with side UI chrome
    const pass2 = await runOcrPass(worker, buffer, PSM.AUTO);
    if (pass2.items.length > best.items.length || (!best.rawText.trim() && pass2.rawText.trim())) {
      best = pass2;
    }
    if (best.items.length > 0) return best;

    // Pass 3 fallback: Sparse text for loose receipts / tilted restaurant bills
    const pass3 = await runOcrPass(worker, buffer, PSM.SPARSE_TEXT);
    if (pass3.items.length > best.items.length || (!best.rawText.trim() && pass3.rawText.trim())) {
      best = pass3;
    }
    return best;
  });

  ocrQueue = task.catch(() => {});
  return task;
}
