import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { createWorker } from 'tesseract.js';
import type { Worker } from 'tesseract.js';
import { parseBillText } from '../shared/splitEngine.ts';
import type { OcrBillResult } from '../shared/types.ts';

const require = createRequire(import.meta.url);
const engData = require('@tesseract.js-data/eng') as {
  code: string;
  gzip: boolean;
  langPath: string;
};

let workerPromise: Promise<Worker> | null = null;

async function getOcrWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = createWorker(engData.code, 1, {
      langPath: engData.langPath,
      gzip: engData.gzip,
      cachePath: path.join(os.tmpdir(), 'splitsmart-tessdata'),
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

export async function extractBillFromBase64(imageBase64: string): Promise<OcrBillResult> {
  const cleaned = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  if (!cleaned) {
    throw new Error('No bill image data provided.');
  }

  const buffer = Buffer.from(cleaned, 'base64');
  if (buffer.length === 0) {
    throw new Error('Invalid image encoding.');
  }

  const worker = await getOcrWorker();
  const { data } = await worker.recognize(buffer);
  const rawText = data.text ?? '';
  const parsed = parseBillText(rawText);

  return {
    rawText,
    ...parsed,
  };
}
