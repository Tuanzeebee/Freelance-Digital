// Checks run on the user's device before anything is uploaded, so a wrong photo is reported at once
// and no document leaves the browser before the user consents. They only guide the user: the server
// reads every document again and never trusts these results.
import type { ReaderOptions } from 'zxing-wasm/reader';
import { foldName, isoDate } from './kycText';

export interface VnIdCard {
  number: string;
  /** The CMND this card replaced, on cards that list one. */
  oldNumber?: string;
  name: string;
  /** YYYY-MM-DD */
  dob: string;
}

export interface PhotoCheck {
  /** Blocks the step: nobody could read this photo. */
  problem?: 'unreadable' | 'too_small' | 'too_dark' | 'too_bright';
  /** A hint only: the threshold is a heuristic and may be wrong for a sharp photo. */
  blurry: boolean;
  card?: VnIdCard;
  /** The photo holds a QR that is not an ID card's. Retaking it cannot change that. */
  foreignQr?: boolean;
}

const MIN_SHORT_EDGE = 600;
const DARK_BELOW = 35;
const BRIGHT_ABOVE = 240;
const BLURRY_BELOW = 40;
const SAMPLE_EDGE = 640;
// Repeated 12 MP reads already ended a Chrome tab in testing, so larger phone photos stop here.
const QR_EDGE = 4096;
// Sharpening a full 12 MP photo took over twice as long and read no more.
const QR_SHARPEN_EDGE = 2400;
// Measured on photos that look sharp: the first radius helps the worse focus, the second a card far from the lens.
const QR_SHARPEN_RADII = [2, 1];
const SHARPEN_AMOUNT = 3;
const QR_OPTIONS: ReaderOptions = { formats: ['QRCode'], maxNumberOfSymbols: 1, characterSet: 'UTF8' };
// Two words or more, so the gender field ("Nam") is never taken for a name.
const CARD_NAME = /^\p{L}[\p{L}\p{M}'.-]*( +[\p{L}\p{M}'.-]+)+$/u;

/** Mean brightness, and the variance of the Laplacian: a blurry photo has few sharp edges. */
export function lumaStats(rgba: Uint8ClampedArray, width: number, height: number): { mean: number; sharpness: number } {
  const luma = new Float32Array(width * height);
  let sum = 0;
  for (let i = 0; i < luma.length; i++) {
    luma[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    sum += luma[i];
  }
  let lapSum = 0;
  let lapSquares = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const lap = luma[i - 1] + luma[i + 1] + luma[i - width] + luma[i + width] - 4 * luma[i];
      lapSum += lap;
      lapSquares += lap * lap;
      count++;
    }
  }
  const lapMean = count ? lapSum / count : 0;
  return { mean: luma.length ? sum / luma.length : 0, sharpness: count ? lapSquares / count - lapMean * lapMean : 0 };
}

function boxBlur(source: Float32Array, width: number, height: number, radius: number): Float32Array {
  const size = 2 * radius + 1;
  const rows = new Float32Array(source.length);
  for (let y = 0; y < height; y++) {
    const line = y * width;
    let sum = source[line] * (radius + 1);
    for (let x = 1; x <= radius; x++) sum += source[line + Math.min(x, width - 1)];
    for (let x = 0; x < width; x++) {
      rows[line + x] = sum / size;
      sum += source[line + Math.min(x + radius + 1, width - 1)] - source[line + Math.max(x - radius, 0)];
    }
  }
  const blurred = new Float32Array(source.length);
  for (let x = 0; x < width; x++) {
    let sum = rows[x] * (radius + 1);
    for (let y = 1; y <= radius; y++) sum += rows[Math.min(y, height - 1) * width + x];
    for (let y = 0; y < height; y++) {
      blurred[y * width + x] = sum / size;
      sum += rows[Math.min(y + radius + 1, height - 1) * width + x] - rows[Math.max(y - radius, 0) * width + x];
    }
  }
  return blurred;
}

/**
 * Unsharp mask, in gray. A card QR packs some 50 modules a side into about a centimetre, so a focus error
 * too small to see on the text merges them. Three box blurs stand in for a Gaussian at a fixed cost.
 */
export function sharpenGray(rgba: Uint8ClampedArray, width: number, height: number, radius: number): void {
  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  const blurred = boxBlur(boxBlur(boxBlur(gray, width, height, radius), width, height, radius), width, height, radius);
  for (let i = 0; i < gray.length; i++) rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = gray[i] + SHARPEN_AMOUNT * (gray[i] - blurred[i]);
}

/**
 * The QR on an ID card, usually number|old number|name|ddmmyyyy|gender|address|issue date. Fields are
 * found by shape, not position, because card generations differ and the newest layout is not published.
 * The server's kycdoc.ParseQR works the same way.
 */
export function parseCardQr(text: string): VnIdCard | undefined {
  const fields = text.trim().split('|').map((f) => f.trim());
  const number = fields.find((f) => /^\d{12}$/.test(f));
  const oldNumber = fields.find((f) => f !== number && /^(\d{9}|\d{12})$/.test(f));
  const name = fields.find((f) => CARD_NAME.test(f));
  const dob = fields.find((f) => /^\d{8}$/.test(f));
  const iso = dob && isoDate(dob);
  return number && name && iso ? { number, ...(oldNumber ? { oldNumber } : {}), name, dob: iso } : undefined;
}

/** Ignores case, accents and spacing, like the server. */
export function sameName(a: string, b: string): boolean {
  return foldName(a) === foldName(b);
}

function pixels(bitmap: ImageBitmap, edge: number, keepDetail = false): ImageData | null {
  const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  if (keepDetail) ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

type QrReader = (data: ImageData) => Promise<string | undefined>;

let reader: Promise<QrReader> | undefined;

/** Loaded on the first photo. The engine lives next to the OCR files, because by default it comes from a CDN. */
function qrReader(): Promise<QrReader> {
  reader ??= import('zxing-wasm/reader')
    .then(({ prepareZXingModule, readBarcodes }): QrReader => {
      prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? `/ocr/${path}` : prefix + path) } });
      return async data => (await readBarcodes(data, QR_OPTIONS))[0]?.text;
    })
    .catch(error => {
      reader = undefined;
      throw error;
    });
  return reader;
}

async function readCard(bitmap: ImageBitmap): Promise<Pick<PhotoCheck, 'card' | 'foreignQr'>> {
  try {
    const read = await qrReader();
    const plain = pixels(bitmap, QR_EDGE);
    let text = plain ? await read(plain) : undefined;
    for (const radius of QR_SHARPEN_RADII) {
      if (text) break;
      const data = pixels(bitmap, QR_SHARPEN_EDGE, true);
      if (!data) break;
      sharpenGray(data.data, data.width, data.height, radius);
      text = await read(data);
    }
    if (!text) return {};
    const card = parseCardQr(text);
    return card ? { card } : { foreignQr: true };
  } catch {
    return {}; // Losing the reader only loses the automatic read: a person looks at every photo anyway.
  }
}

/** The card in a photo already stored, for the reviewer's screen. */
export async function readPhotoQr(photo: Blob): Promise<VnIdCard | undefined> {
  const bitmap = await createImageBitmap(photo);
  try {
    return (await readCard(bitmap)).card;
  } finally {
    bitmap.close();
  }
}

export async function checkPhoto(file: File, readQr: boolean): Promise<PhotoCheck> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return { problem: 'unreadable', blurry: false };
  }
  try {
    if (Math.min(bitmap.width, bitmap.height) < MIN_SHORT_EDGE) return { problem: 'too_small', blurry: false };
    const sample = pixels(bitmap, SAMPLE_EDGE);
    if (!sample) return { problem: 'unreadable', blurry: false };
    const { mean, sharpness } = lumaStats(sample.data, sample.width, sample.height);
    if (mean < DARK_BELOW) return { problem: 'too_dark', blurry: false };
    if (mean > BRIGHT_ABOVE) return { problem: 'too_bright', blurry: false };
    return { blurry: sharpness < BLURRY_BELOW, ...(readQr ? await readCard(bitmap) : {}) };
  } finally {
    bitmap.close();
  }
}
