import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readPhotoQr } from './kycImage';
import { readDocument } from './kycOcr';

const ocr = vi.hoisted(() => ({ qr: undefined as object | undefined, texts: {} as Record<string, string[]>, blocks: undefined as object[] | undefined, created: [] as { lang: string; options: Record<string, unknown>; worker: { setParameters: ReturnType<typeof vi.fn>; terminate: ReturnType<typeof vi.fn> } }[] }));

vi.mock('./kycImage', () => ({ readPhotoQr: vi.fn(async () => ocr.qr) }));
vi.mock('tesseract.js', () => ({
  PSM: { AUTO: '3', SINGLE_BLOCK: '6', SPARSE_TEXT: '11' },
  createWorker: vi.fn(async (lang: string, _oem: number, options: Record<string, unknown>) => {
    const worker = {
      setParameters: vi.fn(async () => undefined),
      recognize: vi.fn(async () => ({ data: { text: ocr.texts[lang].shift() ?? '', blocks: ocr.blocks } })),
      terminate: vi.fn(async () => undefined),
    };
    ocr.created.push({ lang, options, worker });
    return worker;
  }),
}));

const FULL = 'Số: 076081109230\nFull name:\nBÙI QUỐC YẾN\n26/09/1981\n26/09/2021';
const MRZ = 'IDVNM0811092304076081109230<<1\n8109264M3709267VNM<<<<<<<<<<<6';
const photo = new Blob(['x']);

beforeEach(() => {
  ocr.qr = undefined;
  ocr.texts = { vie: [FULL], eng: [MRZ] };
  ocr.blocks = undefined;
  ocr.created = [];
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 1000, height: 600, close: vi.fn() })));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
    getImageData: (_x: number, _y: number, width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4), width, height }),
    putImageData: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('readDocument', () => {
  it('loads the engine from this site, never from a CDN', async () => {
    await readDocument(photo, photo, new AbortController().signal);
    for (const { options } of ocr.created) {
      expect(options).toMatchObject({ workerPath: '/ocr/worker.min.js', corePath: '/ocr/', langPath: '/ocr/', workerBlobURL: false, cacheMethod: 'none' });
    }
  });

  it('combines the printed front and the MRZ on the back', async () => {
    const read = await readDocument(photo, photo, new AbortController().signal);
    expect(read.number).toEqual({ value: '076081109230', source: 'mrz' });
    expect(read.name).toEqual({ value: 'BÙI QUỐC YẾN', source: 'text' });
  });

  it('skips the MRZ when there is no back', async () => {
    const read = await readDocument(photo, undefined, new AbortController().signal);
    expect(ocr.created.map(c => c.lang)).toEqual(['vie']);
    expect(read.dob).toEqual({ value: '1981-09-26', source: 'text' });
  });

  it('reads the name from the engine words, so noise it doubts is left out', async () => {
    const word = (text: string, confidence: number, x0: number) => ({ text, confidence, bbox: { x0, y0: 0, x1: x0 + 100, y1: 40 } });
    ocr.texts = { vie: ['Full name:\nBÙI QUỐC YẾN AC\n26/09/1981\n26/09/2021'], eng: [''] };
    ocr.blocks = [{ paragraphs: [{ lines: [
      { text: 'Full name:', words: [word('Full', 90, 0), word('name:', 90, 110)] },
      { text: 'BÙI QUỐC YẾN AC', words: [word('BÙI', 90, 0), word('QUỐC', 90, 110), word('YẾN', 90, 220), word('AC', 12, 330)] },
    ] }] }];
    const read = await readDocument(photo, undefined, new AbortController().signal);
    expect(read.name?.value).toBe('BÙI QUỐC YẾN');
  });

  it('prefers what the QR says', async () => {
    ocr.qr = { number: '076081109230', name: 'BÙI QUỐC YẾN', dob: '1981-09-26' };
    expect((await readDocument(photo, photo, new AbortController().signal)).name?.source).toBe('qr');
  });

  it('reads again for the fields the first pass missed', async () => {
    ocr.texts.vie = ['Số: 076081109230\n26/09/1981', 'Số: 999\nFull name:\nBÙI QUỐC YẾN\n26/09/1981\n26/09/2021'];
    const read = await readDocument(photo, undefined, new AbortController().signal);
    expect(read.number?.value).toBe('076081109230');
    expect(read.expiry?.value).toBe('2021-09-26');
    expect(ocr.created[0].worker.setParameters).toHaveBeenCalledTimes(2);
  });

  it('stops after one pass when the card agrees with itself', async () => {
    await readDocument(photo, undefined, new AbortController().signal);
    expect(ocr.created[0].worker.setParameters).toHaveBeenCalledTimes(1);
  });

  it('keeps reading when every field is there but the number does not fit the birth date', async () => {
    ocr.texts.vie = [FULL.replace('26/09/1981', '26/09/1931'), FULL];
    const read = await readDocument(photo, undefined, new AbortController().signal);
    expect(read.dob?.value).toBe('1981-09-26');
    expect(ocr.created[0].worker.setParameters).toHaveBeenCalledTimes(2);
  });

  it('reads the QR and both sides at the same time', async () => {
    let finishQr = () => {};
    vi.mocked(readPhotoQr).mockReturnValueOnce(new Promise(resolve => { finishQr = () => resolve(undefined); }));
    const running = readDocument(photo, photo, new AbortController().signal);
    await vi.waitFor(() => expect(ocr.created.map(c => c.lang).sort()).toEqual(['eng', 'vie']));
    finishQr();
    expect((await running).number?.source).toBe('mrz');
  });

  it('stops after one pass when the QR and the MRZ give what the print lacks', async () => {
    ocr.qr = { number: '076081109230', name: 'BÙI QUỐC YẾN', dob: '1981-09-26' };
    ocr.texts.vie = ['26/09/1981', FULL];
    const read = await readDocument(photo, photo, new AbortController().signal);
    expect(read.expiry).toEqual({ value: '2037-09-26', source: 'mrz' });
    expect(ocr.created.find(c => c.lang === 'vie')?.worker.setParameters).toHaveBeenCalledTimes(1);
  });

  it('stops at a misread expiry once the birthday rule settles it', async () => {
    ocr.texts.vie = [FULL.replace('26/09/2021', '26/06/2021')];
    const read = await readDocument(photo, undefined, new AbortController().signal);
    expect(read.expiry).toEqual({ value: '2021-09-26', source: 'rule' });
    expect(read.printedExpiry).toBe('2021-06-26');
    expect(ocr.created[0].worker.setParameters).toHaveBeenCalledTimes(1);
  });

  it('reads on when the print differs from the QR, since the next pass may clear it', async () => {
    ocr.qr = { number: '076081109230', name: 'BÙI QUỐC YẾN', dob: '1981-09-26' };
    ocr.texts.vie = [FULL.replace('076081109230', '076071109230'), FULL];
    const read = await readDocument(photo, undefined, new AbortController().signal);
    expect(read.printDiffers).toBe(false);
    expect(ocr.created[0].worker.setParameters).toHaveBeenCalledTimes(2);
  });

  it('gives up after every pass on a photo with nothing readable', async () => {
    ocr.texts.vie = ['', '', '', ''];
    const read = await readDocument(photo, undefined, new AbortController().signal);
    expect(read.number).toBeUndefined();
    expect(ocr.created[0].worker.setParameters).toHaveBeenCalledTimes(4);
  });

  it('reads the MRZ again without its background when the first read is partial', async () => {
    ocr.texts.eng = ['IDVNM0811092304076081109230<<1', MRZ];
    const read = await readDocument(photo, photo, new AbortController().signal);
    expect(read.expiry).toEqual({ value: '2037-09-26', source: 'mrz' });
    expect(read.number).toEqual({ value: '076081109230', source: 'mrz' });
  });

  it('frees the engine when it finishes and when it fails', async () => {
    await readDocument(photo, photo, new AbortController().signal);
    expect(ocr.created.every(c => c.worker.terminate.mock.calls.length === 1)).toBe(true);
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    ocr.created = [];
    await expect(readDocument(photo, undefined, new AbortController().signal)).rejects.toThrow();
    expect(ocr.created[0].worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('frees a worker that was still starting when the read failed', async () => {
    const { createWorker } = await import('tesseract.js');
    const worker = { setParameters: vi.fn(async () => undefined), recognize: vi.fn(async () => ({ data: { text: '' } })), terminate: vi.fn(async () => undefined) };
    let finishStarting = () => {};
    vi.mocked(createWorker).mockReturnValueOnce(new Promise(resolve => { finishStarting = () => resolve(worker as never); }));
    vi.mocked(readPhotoQr).mockRejectedValueOnce(new Error('broken photo'));
    await expect(readDocument(photo, undefined, new AbortController().signal)).rejects.toThrow('broken photo');
    finishStarting();
    await vi.waitFor(() => expect(worker.terminate).toHaveBeenCalledTimes(1));
  });

  it('stops the engine when the reviewer leaves', async () => {
    const abort = new AbortController();
    ocr.texts.vie = [];
    const running = readDocument(photo, undefined, abort.signal);
    await vi.waitFor(() => expect(ocr.created).toHaveLength(1));
    abort.abort();
    expect(ocr.created[0].worker.terminate).toHaveBeenCalled();
    await running;
  });
});
