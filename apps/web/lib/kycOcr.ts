// Reads a submitted ID card inside the reviewer's browser, so the photos reach no other service and no
// other server has to hold the KYC key (ADR-033). Only a person decides: see lib/kycText.ts.
import type { Worker, WorkerOptions } from 'tesseract.js';
import { readPhotoQr } from './kycImage';
import { CardRead, combineReads, DocumentReading, enhanceForOcr, mergeReads, OCR_PASSES, parseCardText, parseMrz, readIsComplete, removeBackground } from './kycText';

const OCR_WIDTH = 2000;
// The zone is at the bottom of the back. Reading only that keeps the rest from being taken for it.
const MRZ_TOP = 0.55;
const MRZ_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<';
const LSTM_ONLY = 1;
// Served from public/ocr (scripts/copy-ocr-assets.mjs). The library's defaults load from a CDN.
const ASSETS: Partial<WorkerOptions> = { workerPath: '/ocr/worker.min.js', corePath: '/ocr/', langPath: '/ocr/', gzip: true, workerBlobURL: false, cacheMethod: 'none' };

async function prepared(photo: Blob, clean: boolean, top = 0): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(photo);
  try {
    const from = Math.round(bitmap.height * top);
    const canvas = document.createElement('canvas');
    canvas.width = OCR_WIDTH;
    canvas.height = Math.round(((bitmap.height - from) * OCR_WIDTH) / bitmap.width);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('canvas unavailable');
    ctx.drawImage(bitmap, 0, from, bitmap.width, bitmap.height - from, 0, 0, canvas.width, canvas.height);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    if (clean) removeBackground(image.data, image.width, image.height);
    else enhanceForOcr(image.data);
    ctx.putImageData(image, 0, 0);
    return canvas;
  } finally {
    bitmap.close();
  }
}

/** Passes cost about a second each, so it stops as soon as `settled` finds nothing left to learn from them. */
async function readFront(worker: Worker, photo: Blob, modes: { auto: string; sparse: string }, settled: (text: CardRead) => Promise<boolean>): Promise<CardRead> {
  const reads: CardRead[] = [];
  const pages = new Map<boolean, HTMLCanvasElement>();
  for (const { clean, sparse } of OCR_PASSES) {
    const page = pages.get(clean) ?? (await prepared(photo, clean));
    pages.set(clean, page);
    await worker.setParameters({ tessedit_pageseg_mode: (sparse ? modes.sparse : modes.auto) as never });
    const { data } = await worker.recognize(page, {}, { text: true, blocks: true });
    reads.push(parseCardText(data.text, undefined, data.blocks?.flatMap(b => b.paragraphs.flatMap(p => p.lines))));
    if (await settled(mergeReads(reads))) break;
  }
  return mergeReads(reads);
}

async function readBack(worker: Worker, photo: Blob): Promise<CardRead> {
  const read = parseMrz((await worker.recognize(await prepared(photo, false, MRZ_TOP))).data.text);
  if (read.number && read.dob && (read.expiry || read.noExpiry)) return read;
  const again = parseMrz((await worker.recognize(await prepared(photo, true, MRZ_TOP))).data.text);
  return { ...again, ...Object.fromEntries(Object.entries(read).filter(([, value]) => value)) };
}

/**
 * The QR and both sides are read at once, because none of them waits for another. Stops at `signal`: the
 * reviewer left this submission, and the engine is heavy to keep running.
 */
export async function readDocument(front: Blob, back: Blob | undefined, signal: AbortSignal): Promise<DocumentReading> {
  const { createWorker, PSM } = await import('tesseract.js');
  const workers: Worker[] = [];
  let stopped = signal.aborted;
  const stop = () => {
    stopped = true;
    workers.splice(0).forEach(worker => void worker.terminate());
  };
  const start = async (lang: string) => {
    const worker = await createWorker(lang, LSTM_ONLY, ASSETS);
    workers.push(worker);
    if (stopped) stop();
    return worker;
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    const qr = readPhotoQr(front).then(card => card ?? (back ? readPhotoQr(back) : undefined));
    const mrz = back
      ? start('eng').then(async eng => {
        await eng.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, tessedit_char_whitelist: MRZ_CHARS });
        return readBack(eng, back);
      })
      : Promise.resolve<CardRead>({});
    const settled = async (text: CardRead) => {
      const [card, zone] = await Promise.all([qr, mrz]);
      return readIsComplete(combineReads(card, zone, text));
    };
    const text = start('vie').then(vie => readFront(vie, front, { auto: PSM.AUTO, sparse: PSM.SPARSE_TEXT }, settled));
    const [card, zone, printed] = await Promise.all([qr, mrz, text]);
    return combineReads(card, zone, printed);
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
  }
}
