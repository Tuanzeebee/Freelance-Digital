// Turns what a reviewer's browser reads from an ID card into fields to compare (ADR-033). Everything here
// is a suggestion for the person deciding, so a field that is not certain stays empty instead of guessed.

export interface CardRead {
  number?: string;
  name?: string;
  /** YYYY-MM-DD */
  dob?: string;
  /** YYYY-MM-DD */
  expiry?: string;
  /** The card says it never expires. */
  noExpiry?: boolean;
  oldNumber?: string;
  /** The name on the MRZ. It has no accents or check digit, so it only trims the printed name. */
  latinName?: string;
}

/** The words of a line as the OCR engine reports them. */
export interface OcrLine {
  text: string;
  words: { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }[];
}

export type ReadSource = 'qr' | 'mrz' | 'text' | 'rule';

export interface ReadField {
  value: string;
  source: ReadSource;
}

export interface DocumentReading {
  number?: ReadField;
  /** The earlier CMND listed in the QR. It is held for the account on approval, so it cannot verify another one. */
  oldNumber?: string;
  name?: ReadField;
  dob?: ReadField;
  expiry?: ReadField;
  /** What the print said when `expiry` was corrected by the birthday rule, for the reviewer to compare with the photo. */
  printedExpiry?: string;
  noExpiry: boolean;
  /** The printed expiry is not a birthday this card could end on, and none is close enough to take its place. */
  expiryDoubtful: boolean;
  /** The printed number or date differs from the QR. OCR can misread, so this only asks for a closer look. */
  printDiffers: boolean;
}

const DATE = /(?<!\d)(\d{2})\s?[/\-.]\s?(\d{2})\s?[/\-.]\s?(\d{4})(?!\d)/g;
const NAME_LABEL = /full\s*name|surname|given\s*names|h[ọo].*t[êe]n/i;
const UPPER_WORD = /^\p{Lu}[\p{Lu}\p{M}]*$/u;
const MRZ_ID_LINE = /VNM([0-9A-Z]{9})([0-9A-Z])([0-9A-Z]{12})/;
const MRZ_DATES_LINE = /([0-9A-Z]{6})([0-9A-Z])[MFX<]([0-9A-Z]{6})([0-9A-Z])VNM/;
const MRZ_NAME_LINE = /^([A-Z]{2,})<<([A-Z]+(?:<[A-Z]+)*)/m;
const MRZ_NO_EXPIRY = '991231';
const NO_EXPIRY_TEXT = /kh[ôo]ng\s*th[ờo]i\s*h[ạa]n/i;
// Measured on noise around names: the engine trusts it far less, and it sits well away from the name.
const MIN_WORD_CONFIDENCE = 30;
const MAX_WORD_GAP_IN_HEIGHTS = 3;
// A card ends on the holder's birthday at one of these ages.
const EXPIRY_AGES = [14, 25, 40, 60];
// A real card lost one digit of its month. Two of the four still point at the birthday; more could be any date.
const MAX_EXPIRY_MISREADS = 2;
const BACKGROUND_RADIUS = 40;
const INK_BELOW = 0.55;

/** Light cards read best as they are and patterned ones without their background, and a second layout mode finds what the first skips. */
export const OCR_PASSES = [
  { clean: false, sparse: false },
  { clean: true, sparse: false },
  { clean: true, sparse: true },
  { clean: false, sparse: true },
] as const;

/** YYYY-MM-DD, or undefined when that date does not exist. */
export function isoDate(ddmmyyyy: string): string | undefined {
  const iso = `${ddmmyyyy.slice(4)}-${ddmmyyyy.slice(2, 4)}-${ddmmyyyy.slice(0, 2)}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : undefined;
}

/** Ignores case, accents and spacing, like the server. */
export function foldName(s: string): string {
  return s.normalize('NFD').replace(/\p{Mn}/gu, '').replace(/[đĐ]/g, 'd').toUpperCase().split(/\s+/).filter(Boolean).join(' ');
}

function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** OCR adds or swaps the odd letter, so a near match asks for a look instead of claiming the names differ. */
export function nameMatch(declared: string, read: string): 'same' | 'near' | 'different' {
  const wanted = foldName(declared);
  const seen = foldName(read);
  const distance = editDistance(wanted, seen);
  if (distance === 0) return 'same';
  return distance <= 2 || (seen.startsWith(`${wanted} `) && distance <= 3) ? 'near' : 'different';
}

/** Digits 4 to 6 of a 12-digit number carry the birth century and year, so a fake or misread one often shows. */
export function numberFitsBirth(number: string, dob: string): boolean {
  return 19 + Math.floor(Number(number[3]) / 2) === Math.floor(Number(dob.slice(0, 4)) / 100) && number.slice(4, 6) === dob.slice(2, 4);
}

/** On a CCCD or Căn cước, the expiry is a birthday at a fixed age, so most misread dates do not fit. */
export function expiryFitsBirth(expiry: string, dob: string): boolean {
  return expiry.slice(5) === dob.slice(5) && EXPIRY_AGES.includes(Number(expiry.slice(0, 4)) - Number(dob.slice(0, 4)));
}

/**
 * The birthday a misread expiry stands for. The birth date gives the day and month, but only the print can
 * tell the year: one digit separates 2036 from 2006, so a year no card ends in is never moved to one.
 */
export function lawfulExpiry(expiry: string, dob: string): string | undefined {
  const year = expiry.slice(0, 4);
  const misreads = [...expiry.slice(5)].filter((c, i) => c !== dob[i + 5]).length;
  if (misreads > MAX_EXPIRY_MISREADS || !EXPIRY_AGES.includes(Number(year) - Number(dob.slice(0, 4)))) return undefined;
  return isoDate(`${dob.slice(8)}${dob.slice(5, 7)}${year}`);
}

function datesIn(text: string): string[] {
  const found = [...text.matchAll(DATE)].map(([, d, m, y]) => isoDate(`${d}${m}${y}`));
  return [...new Set(found.filter((d): d is string => !!d))].sort();
}

function numberIn(lines: string[], dates: string[]): string | undefined {
  const found = lines.flatMap(l => l.replace(/(\d)\s+(?=\d)/g, '$1').match(/(?<!\d)\d{12}(?!\d)/g) ?? []);
  return found.find(n => dates.some(d => numberFitsBirth(n, d))) ?? found[0];
}

function nameAfterLabel(lines: string[]): string | undefined {
  const at = lines.findIndex(l => NAME_LABEL.test(l));
  if (at < 0) return undefined;
  for (const line of [lines[at].split(':').pop() ?? '', ...lines.slice(at + 1, at + 3)]) {
    const words = line.trim().split(/\s+/).filter(w => UPPER_WORD.test(w));
    if (words.length >= 2) return words.join(' ');
  }
  return undefined;
}

function nameWords(line: OcrLine): string[] {
  const words = line.words.filter(w => UPPER_WORD.test(w.text.trim()) && w.confidence >= MIN_WORD_CONFIDENCE);
  const kept = words.slice(0, 1);
  for (const word of words.slice(1)) {
    const last = kept[kept.length - 1];
    if (word.bbox.x0 - last.bbox.x1 > (last.bbox.y1 - last.bbox.y0) * MAX_WORD_GAP_IN_HEIGHTS) break;
    kept.push(word);
  }
  return kept.map(w => w.text.trim());
}

/** Like nameAfterLabel, but it can tell noise from the name by the engine's confidence and the spacing. */
export function nameFromLines(lines: OcrLine[]): string | undefined {
  const at = lines.findIndex(l => NAME_LABEL.test(l.text));
  if (at < 0) return undefined;
  return lines.slice(at, at + 3).map(nameWords).find(words => words.length >= 2)?.join(' ');
}

/**
 * The front of a card as OCR text. Dates go by order, not by their labels, because labels are small and
 * get misread: the birth date comes first and the expiry last. A card valid for life has no expiry.
 */
export function parseCardText(text: string, today = new Date(), ocrLines?: OcrLine[]): CardRead {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const dates = datesIn(text);
  const now = today.toISOString().slice(0, 10);
  const first = dates[0];
  const dob = first && first <= now ? first : undefined;
  const last = dates[dates.length - 1];
  const expiry = last && (dates.length > 1 || last > now) ? last : undefined;
  const name = ocrLines ? nameFromLines(ocrLines) : nameAfterLabel(lines);
  return { number: numberIn(lines, dates), name, dob, expiry, noExpiry: NO_EXPIRY_TEXT.test(text) || undefined };
}

const mrzDigits = (s: string) => s.replace(/[OQDU]/g, '0').replace(/[IL]/g, '1').replace(/Z/g, '2').replace(/S/g, '5').replace(/B/g, '8').replace(/G/g, '6');

function checkDigit(digits: string): string {
  const weights = [7, 3, 1];
  return String([...digits].reduce((sum, c, i) => sum + Number(c) * weights[i % 3], 0) % 10);
}

function mrzDate(yymmdd: string, century: (yy: number) => number): string | undefined {
  const yy = Number(yymmdd.slice(0, 2));
  return isoDate(`${yymmdd.slice(4)}${yymmdd.slice(2, 4)}${century(yy) + yy}`);
}

function mrzName(zone: string): string | undefined {
  const line = zone.match(MRZ_NAME_LINE);
  if (!line) return undefined;
  const given = line[2].split('<');
  // OCR reads the trailing filler as letters like these, and no name is made of them alone.
  const end = given.findIndex(word => /^[KLC]+$/.test(word));
  return [line[1], ...(end < 0 ? given : given.slice(0, end))].join(' ');
}

/**
 * The machine-readable zone on the back (ICAO 9303 TD1). Each date and number is taken only when its check
 * digit agrees, so a misread cannot pass as a result. 991231 is how the zone says a card never expires.
 */
export function parseMrz(text: string, today = new Date()): CardRead {
  const joined = text.toUpperCase().replace(/[^A-Z0-9<\n]/g, '');
  const read: CardRead = { latinName: mrzName(joined) };
  const id = joined.match(MRZ_ID_LINE);
  if (id) {
    const [doc, check, number] = id.slice(1).map(mrzDigits);
    if (/^\d{21}$/.test(doc + number) && check === checkDigit(doc) && number.endsWith(doc)) read.number = number;
  }
  const dates = joined.match(MRZ_DATES_LINE);
  if (dates) {
    const [birth, birthCheck, expiry, expiryCheck] = dates.slice(1).map(mrzDigits);
    const thisYear = today.getUTCFullYear() % 100;
    if (/^\d{6}$/.test(birth) && birthCheck === checkDigit(birth)) read.dob = mrzDate(birth, yy => (yy > thisYear ? 1900 : 2000));
    if (/^\d{6}$/.test(expiry) && expiryCheck === checkDigit(expiry)) {
      if (expiry === MRZ_NO_EXPIRY) read.noExpiry = true;
      else read.expiry = mrzDate(expiry, () => 2000);
    }
  }
  return read;
}

/** The print has the accents and the MRZ knows where the name ends, so noise after it can go. */
function trimToMrz(name: string | undefined, latinName: string | undefined): string | undefined {
  if (!name || !latinName) return name;
  const words = name.split(' ');
  const kept = words.slice(0, latinName.split(' ').length).join(' ');
  return foldName(kept) === foldName(latinName) ? kept : name;
}

/** Fills each field from the most trustworthy source that has it: the QR, then the check-digited MRZ, then OCR text. */
export function combineReads(qr: CardRead | undefined, mrzRead: CardRead, textRead: CardRead): DocumentReading {
  // A check digit misses some double misreads, so the birth year inside the number settles a disagreement.
  const number = qr?.number ?? mrzRead.number ?? textRead.number;
  const fits = (dob?: string) => !!dob && !!number && numberFitsBirth(number, dob);
  const text = { ...textRead, name: trimToMrz(textRead.name, mrzRead.latinName) };
  const mrz = !fits(mrzRead.dob) && fits(text.dob) ? { ...mrzRead, dob: undefined } : mrzRead;
  const field = (key: 'number' | 'name' | 'dob' | 'expiry'): ReadField | undefined => {
    const value = qr?.[key] ?? (key === 'name' ? undefined : mrz[key]) ?? text[key];
    if (!value) return undefined;
    return { value, source: qr?.[key] ? 'qr' : key !== 'name' && mrz[key] ? 'mrz' : 'text' };
  };
  const differs = (key: 'number' | 'dob') => !!qr?.[key] && [mrz[key], text[key]].some(v => v && v !== qr[key]);
  const dob = field('dob');
  const noExpiry = !!(mrz.noExpiry || text.noExpiry);
  const expiry = noExpiry ? undefined : field('expiry');
  const misread = expiry?.source === 'text' && number?.length === 12 && !!dob && !expiryFitsBirth(expiry.value, dob.value);
  // A birth date that may be misread itself would only pass the mistake on.
  const lawful = misread && (dob.source !== 'text' || fits(dob.value)) ? lawfulExpiry(expiry.value, dob.value) : undefined;
  return {
    number: field('number'),
    oldNumber: qr?.oldNumber,
    name: field('name'),
    dob,
    expiry: lawful ? { value: lawful, source: 'rule' } : expiry,
    printedExpiry: lawful ? expiry?.value : undefined,
    noExpiry,
    expiryDoubtful: misread && !lawful,
    printDiffers: differs('number') || differs('dob'),
  };
}

/** The most frequent value, or the first of those tied. `key` decides which values count as the same. */
function mostCommon(values: (string | undefined)[], key: (value: string) => string = v => v): string | undefined {
  const present = values.filter((v): v is string => !!v);
  const count = (value: string) => present.filter(v => key(v) === key(value)).length;
  return present.reduce<string | undefined>((best, v) => (best === undefined || count(v) > count(best) ? v : best), undefined);
}

/**
 * Joins the passes over one photo. A number and a birth date that agree with each other are taken over
 * any others, because two independent misreads rarely do. The rest goes by majority.
 */
export function mergeReads(reads: CardRead[]): CardRead {
  const numbers = reads.map(r => r.number);
  const dobs = reads.map(r => r.dob);
  const expiries = reads.map(r => r.expiry);
  const fitting = numbers.flatMap(n => dobs.map(d => [n, d])).find(([n, d]) => n && d && numberFitsBirth(n, d));
  const dob = fitting?.[1] ?? mostCommon(dobs);
  return {
    number: fitting?.[0] ?? mostCommon(numbers),
    name: mostCommon(reads.map(r => r.name), foldName),
    dob,
    expiry: expiries.find(e => e && dob && expiryFitsBirth(e, dob)) ?? mostCommon(expiries),
    noExpiry: reads.some(r => r.noExpiry) || undefined,
  };
}

/**
 * Enough to stop reading: every field is there, whichever source gave it, the number and expiry agree with
 * the birth date, and the print does not differ from the QR, which a further pass may show to be a misread.
 */
export function readIsComplete({ number, name, dob, expiry, noExpiry, expiryDoubtful, printDiffers }: DocumentReading): boolean {
  if (printDiffers || !number || !name || !dob || !numberFitsBirth(number.value, dob.value)) return false;
  return noExpiry || (!!expiry && !expiryDoubtful);
}

/**
 * Black text on white. Cards print a fine pattern behind the text, which Tesseract's own threshold keeps
 * and then reads as hundreds of stray accents. Comparing each pixel with its neighbourhood drops the
 * pattern and uneven light. Both settings were measured on patterned synthetic cards.
 */
export function removeBackground(rgba: Uint8ClampedArray, width: number, height: number): void {
  const row = width + 1;
  const sums = new Float64Array(row * (height + 1));
  // The darkest of green and blue keeps red print dark, and red ink is how the card number is printed.
  const ink = (i: number) => Math.min(rgba[i * 4 + 1], rgba[i * 4 + 2]);
  for (let y = 1; y <= height; y++) {
    let line = 0;
    for (let x = 1; x <= width; x++) {
      line += ink((y - 1) * width + x - 1);
      sums[y * row + x] = sums[(y - 1) * row + x] + line;
    }
  }
  const dark = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - BACKGROUND_RADIUS);
    const bottom = Math.min(height, y + BACKGROUND_RADIUS + 1);
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - BACKGROUND_RADIUS);
      const right = Math.min(width, x + BACKGROUND_RADIUS + 1);
      const total = sums[bottom * row + right] - sums[top * row + right] - sums[bottom * row + left] + sums[top * row + left];
      dark[y * width + x] = ink(y * width + x) < (total / ((right - left) * (bottom - top))) * INK_BELOW ? 1 : 0;
    }
  }
  for (let i = 0; i < dark.length; i++) rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = dark[i] ? 0 : 255;
}

/** Gray with the contrast stretched between the 1st and 99th percentiles, which lifts text off a patterned card. */
export function enhanceForOcr(rgba: Uint8ClampedArray): void {
  const pixels = rgba.length / 4;
  const histogram = new Uint32Array(256);
  for (let i = 0; i < pixels; i++) {
    const gray = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
    rgba[i * 4] = gray;
    histogram[gray]++;
  }
  let low = 0;
  let high = 255;
  for (let seen = 0; low < 255 && (seen += histogram[low]) < pixels * 0.01;) low++;
  for (let seen = 0; high > 0 && (seen += histogram[high]) < pixels * 0.01;) high--;
  const span = Math.max(1, high - low);
  for (let i = 0; i < pixels; i++) {
    const value = Math.min(255, Math.max(0, ((rgba[i * 4] - low) * 255) / span));
    rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = value;
  }
}
