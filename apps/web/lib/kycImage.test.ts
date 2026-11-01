import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkPhoto, lumaStats, parseCardQr, readPhotoQr, sameName, sharpenGray } from './kycImage';

const zxing = vi.hoisted(() => ({ prepareZXingModule: vi.fn(), readBarcodes: vi.fn() }));
vi.mock('zxing-wasm/reader', () => zxing);

const flat = (w: number, h: number, value: number) => new Uint8ClampedArray(w * h * 4).fill(value);
const checker = (w: number, h: number) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.fill((x + y) % 2 ? 255 : 0, (y * w + x) * 4, (y * w + x) * 4 + 4);
  return data;
};

describe('photo checks', () => {
  it('measures brightness', () => {
    expect(lumaStats(flat(10, 10, 20), 10, 10).mean).toBeCloseTo(20, 0);
    expect(lumaStats(flat(10, 10, 250), 10, 10).mean).toBeCloseTo(250, 0);
  });

  it('tells a flat photo from a detailed one', () => {
    expect(lumaStats(flat(20, 20, 128), 20, 20).sharpness).toBe(0);
    expect(lumaStats(checker(20, 20), 20, 20).sharpness).toBeGreaterThan(1000);
  });

  it('reads a card QR and keeps only what is needed', () => {
    expect(parseCardQr('079203001234|123456789|Nguyễn Văn An|01021999|Nam|12 Lê Lợi|15082021')).toEqual({ number: '079203001234', oldNumber: '123456789', name: 'Nguyễn Văn An', dob: '1999-02-01' });
  });

  it('finds the fields by their shape, whatever the layout', () => {
    for (const text of [
      '079203001234||Nguyễn Văn An|01021999|Nam|12 Lê Lợi|15082021',
      '079203001234|Nguyễn Văn An|01021999|Nam|12 Lê Lợi|15082021',
      '079203001234|Nguyễn Văn An|01021999|x|',
      '079203001234|Nguyễn Văn An|01021999',
    ]) expect(parseCardQr(text)).toEqual({ number: '079203001234', name: 'Nguyễn Văn An', dob: '1999-02-01' });
  });

  it('keeps an old number only from a number field', () => {
    expect(parseCardQr('079203001234|079203001234|Nguyễn Văn An|01021999')?.oldNumber).toBeUndefined();
    expect(parseCardQr('079203001234|079203009999|Nguyễn Văn An|01021999')?.oldNumber).toBe('079203009999');
  });

  it('rejects a QR that is not an ID card', () => {
    expect(parseCardQr('https://example.com/promo')).toBeUndefined();
    expect(parseCardQr('a|b|c|d|e|f')).toBeUndefined();
    expect(parseCardQr('079203001234|1||01021999|Nam|Addr')).toBeUndefined();
    expect(parseCardQr('079203001234|123|Nguyễn Văn An|99999999|Nam|Addr|15082021')).toBeUndefined();
    expect(parseCardQr('079203001234|123|Nguyễn Văn An|31021999|Nam|Addr|15082021')).toBeUndefined();
    expect(parseCardQr('12345|123|Nguyễn Văn An|01021999|Nam|Addr|15082021')).toBeUndefined();
  });

  it('compares names ignoring case, accents and spacing', () => {
    expect(sameName('Nguyễn Văn An', 'NGUYỄN  VĂN AN')).toBe(true);
    expect(sameName('Đặng Thị Đào', 'dang thi dao')).toBe(true);
    expect(sameName('Nguyễn Văn An', 'Nguyễn Văn Anh')).toBe(false);
  });
});

describe('sharpenGray', () => {
  const gray = (data: Uint8ClampedArray, i: number) => data[i * 4];
  const step = (w: number, h: number, low: number, high: number) => {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([x < w / 2 ? low : high, x < w / 2 ? low : high, x < w / 2 ? low : high, 255], (y * w + x) * 4);
    return data;
  };

  it('leaves a flat photo as it is, up to the edges', () => {
    const data = flat(12, 9, 128);
    sharpenGray(data, 12, 9, 2);
    expect(new Set(data)).toEqual(new Set([128]));
  });

  it('pushes the two sides of an edge apart', () => {
    const data = step(24, 8, 100, 150);
    sharpenGray(data, 24, 8, 2);
    expect(gray(data, 4 * 24 + 11)).toBeLessThan(100);
    expect(gray(data, 4 * 24 + 12)).toBeGreaterThan(150);
    expect(gray(data, 4 * 24)).toBe(100);
    expect(gray(data, 4 * 24 + 23)).toBe(150);
  });

  it('keeps values in range and the alpha channel', () => {
    const data = step(24, 8, 0, 255);
    sharpenGray(data, 24, 8, 1);
    expect(gray(data, 11)).toBe(0);
    expect(gray(data, 12)).toBe(255);
    expect(data[3]).toBe(255);
  });

  it('turns colour into gray', () => {
    const data = flat(8, 8, 0);
    for (let i = 0; i < 64; i++) data.set([200, 100, 50, 255], i * 4);
    sharpenGray(data, 8, 8, 1);
    expect([data[0], data[1], data[2]]).toEqual([124, 124, 124]);
  });
});

describe('reading the QR in a photo', () => {
  const photo = new File(['x'], 'card.jpg', { type: 'image/jpeg' });
  const CARD_QR = '079203001234|123456789|Nguyễn Văn An|01021999|Nam|12 Lê Lợi|15082021';
  const bitmap = (width: number, height: number) => ({ width, height, close: vi.fn() });
  const edges = () => zxing.readBarcodes.mock.calls.map(([data]) => Math.max(data.width, data.height));

  beforeEach(() => {
    zxing.readBarcodes.mockReset();
    zxing.readBarcodes.mockResolvedValue([]);
    vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap(3000, 2000)));
    HTMLCanvasElement.prototype.getContext = vi.fn(function getContext(this: HTMLCanvasElement) {
      return { drawImage: vi.fn(), getImageData: () => ({ data: flat(this.width, this.height, 128), width: this.width, height: this.height }) };
    }) as never;
  });
  afterEach(() => vi.unstubAllGlobals());

  it('returns the card', async () => {
    zxing.readBarcodes.mockResolvedValue([{ text: CARD_QR }]);
    const check = await checkPhoto(photo, true);
    expect(check.card?.number).toBe('079203001234');
    expect(check.foreignQr).toBeUndefined();
  });

  it('tells a QR it cannot understand from no QR at all', async () => {
    zxing.readBarcodes.mockResolvedValue([{ text: 'https://example.com/promo' }]);
    const check = await checkPhoto(photo, true);
    expect(check).toMatchObject({ foreignQr: true });
    expect(check.card).toBeUndefined();
    expect(zxing.readBarcodes).toHaveBeenCalledTimes(1);
  });

  it('sharpens twice before saying there is no QR', async () => {
    const check = await checkPhoto(photo, true);
    expect(check.card).toBeUndefined();
    expect(check.foreignQr).toBeUndefined();
    expect(zxing.readBarcodes).toHaveBeenCalledTimes(3);
  });

  it('finds a QR that only shows once the photo is sharpened', async () => {
    zxing.readBarcodes.mockResolvedValueOnce([]).mockResolvedValueOnce([{ text: CARD_QR }]);
    expect((await checkPhoto(photo, true)).card?.number).toBe('079203001234');
    expect(zxing.readBarcodes).toHaveBeenCalledTimes(2);
  });

  it('reads a large photo at full size and sharpens a smaller copy', async () => {
    await checkPhoto(photo, true);
    expect(edges()).toEqual([3000, 2400, 2400]);
  });

  it('caps the size of a very large photo', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap(8000, 6000)));
    await checkPhoto(photo, true);
    expect(edges()[0]).toBe(4096);
  });

  it('does not enlarge a small photo', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap(1200, 800)));
    await checkPhoto(photo, true);
    expect(edges()).toEqual([1200, 1200, 1200]);
  });

  it('does not look for a QR unless asked', async () => {
    await checkPhoto(photo, false);
    expect(zxing.readBarcodes).not.toHaveBeenCalled();
  });

  it('treats a reader that fails as a QR not read, and still releases the photo', async () => {
    const open = bitmap(3000, 2000);
    vi.stubGlobal('createImageBitmap', vi.fn(async () => open));
    zxing.readBarcodes.mockRejectedValue(new Error('no engine'));
    expect(await checkPhoto(photo, true)).toEqual({ blurry: expect.any(Boolean) });
    expect(open.close).toHaveBeenCalled();
  });

  it('keeps the photo open until the reader has finished', async () => {
    const open = bitmap(3000, 2000);
    vi.stubGlobal('createImageBitmap', vi.fn(async () => open));
    zxing.readBarcodes.mockImplementation(async () => {
      expect(open.close).not.toHaveBeenCalled();
      return [{ text: CARD_QR }];
    });
    expect(await readPhotoQr(photo)).toMatchObject({ number: '079203001234' });
    expect(open.close).toHaveBeenCalled();
  });

  it('loads the reader from this site, never from a CDN', async () => {
    await checkPhoto(photo, true);
    const { locateFile } = zxing.prepareZXingModule.mock.calls[0][0].overrides;
    expect(locateFile('zxing_reader.wasm', 'https://cdn.example/')).toBe('/ocr/zxing_reader.wasm');
  });
});
