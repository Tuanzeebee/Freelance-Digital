import { describe, expect, it } from 'vitest';
import { CardRead, combineReads, enhanceForOcr, expiryFitsBirth, lawfulExpiry, mergeReads, nameFromLines, nameMatch, numberFitsBirth, parseCardText, parseMrz, readIsComplete, removeBackground } from './kycText';
import type { OcrLine } from './kycText';

const TODAY = new Date('2026-10-31T00:00:00Z');
const FRONT = `CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
CĂN CƯỚC CÔNG DÂN
Số / No.: 076081109230
Họ và tên / Full name:
BÙI QUỐC YẾN
Ngày sinh / Date of birth: 26/09/1981
Giới tính / Sex: Nam  Quốc tịch / Nationality: Việt Nam
Có giá trị đến: 26/09/2037`;
const MRZ = `IDVNM0811092304076081109230<<1
8109264M3709267VNM<<<<<<<<<<<6
BUI<<QUOC<YEN<<<<<<<<<<<<<<<<<`;

describe('parseCardText', () => {
  it('reads every field of a card', () => {
    expect(parseCardText(FRONT, TODAY)).toEqual({ number: '076081109230', name: 'BÙI QUỐC YẾN', dob: '1981-09-26', expiry: '2037-09-26' });
  });

  it('tells the dates apart by order when the labels are misread', () => {
    const read = parseCardText(FRONT.replace('Date of birth', 'Date of binh').replace('Ngày sinh', 'Ngày xinh').replace('Có giá trị đến', 'Có giá iểến'), TODAY);
    expect(read.dob).toBe('1981-09-26');
    expect(read.expiry).toBe('2037-09-26');
  });

  it('keeps an expiry that has passed, so the reviewer can see it', () => {
    expect(parseCardText(FRONT.replace('26/09/2037', '26/09/2021'), TODAY).expiry).toBe('2021-09-26');
  });

  it('reads no expiry on a card valid for life', () => {
    const read = parseCardText(FRONT.replace('Có giá trị đến: 26/09/2037', 'Có giá trị đến: Không thời hạn'), TODAY);
    expect(read.dob).toBe('1981-09-26');
    expect(read.expiry).toBeUndefined();
  });

  it('takes a lone future date as the expiry, not the birth date', () => {
    const read = parseCardText('Có giá trị đến: 26/09/2037', TODAY);
    expect(read.expiry).toBe('2037-09-26');
    expect(read.dob).toBeUndefined();
  });

  it('leaves out a number with the wrong length and a date that does not exist', () => {
    const read = parseCardText(FRONT.replace('076081109230', '0760811409230').replace('26/09/1981', '31/02/1981'), TODAY);
    expect(read.number).toBeUndefined();
    expect(read.dob).toBeUndefined();
    expect(read.expiry).toBe('2037-09-26');
  });

  it('joins a number split by spaces', () => {
    expect(parseCardText(FRONT.replace('076081109230', '076 081 109 230'), TODAY).number).toBe('076081109230');
  });

  it('prefers the number that fits a date on the card', () => {
    expect(parseCardText(FRONT.replace('Họ và tên', '123456789012\nHọ và tên'), TODAY).number).toBe('076081109230');
  });

  it('reads the name on the label line', () => {
    expect(parseCardText('Họ và tên / Full name: BÙI QUỐC YẾN', TODAY).name).toBe('BÙI QUỐC YẾN');
  });

  it('reads no name without its label or from a single word', () => {
    expect(parseCardText('BÙI QUỐC YẾN', TODAY).name).toBeUndefined();
    expect(parseCardText('Full name:\nYẾN', TODAY).name).toBeUndefined();
  });
});

describe('parseMrz', () => {
  it('reads the fields when their check digits agree', () => {
    expect(parseMrz(MRZ, TODAY)).toMatchObject({ number: '076081109230', dob: '1981-09-26', expiry: '2037-09-26' });
  });

  it('finds the zone even when OCR drops the first letter', () => {
    expect(parseMrz(MRZ.slice(1), TODAY).number).toBe('076081109230');
  });

  it('repairs letters read in place of digits', () => {
    expect(parseMrz(MRZ.replace('0811092304', 'O811O923O4').replace('8109264M', 'B109264M'), TODAY).dob).toBe('1981-09-26');
  });

  it('drops a value whose check digit disagrees', () => {
    const read = parseMrz(MRZ.replace('8109264M', '8109274M').replace('M3709267', 'M3709277').replace('0811092304', '0811092314'), TODAY);
    expect(read).toEqual({ latinName: 'BUI QUOC YEN' });
  });

  it('drops a number that does not contain its document digits', () => {
    expect(parseMrz(MRZ.replace('076081109230<<', '076081109231<<'), TODAY).number).toBeUndefined();
  });

  it('puts a birth year in this century only when it has passed', () => {
    const line = (birth: string, check: string) => `${birth}${check}M3709267VNM`;
    expect(parseMrz(line('040101', '0'), TODAY).dob).toBe('2004-01-01');
    expect(parseMrz(line('990101', '8'), TODAY).dob).toBe('1999-01-01');
  });

  it('finds nothing in other text', () => {
    expect(parseMrz('CỤC TRƯỞNG CỤC CẢNH SÁT', TODAY)).toEqual({});
  });

  it('reads 991231 as a card that never expires, not as a date', () => {
    const read = parseMrz('IDVNM0440092711001044009271<<2\n4407021M9912315VNM<<<<<<<<<<<4\nTHANH<<QUANG<BAO<<<<<<<<<<<<<', TODAY);
    expect(read).toMatchObject({ number: '001044009271', dob: '1944-07-02', noExpiry: true });
    expect(read.expiry).toBeUndefined();
  });

  it('reads the name and stops at filler that OCR turned into letters', () => {
    expect(parseMrz('4407021M9912315VNMKKLLL\nTHANH<<QUANG<BAO<K<KLLLLLLLLLLLLL', TODAY).latinName).toBe('THANH QUANG BAO');
    expect(parseMrz('LE<<THI<KHANH<<<<<', TODAY).latinName).toBe('LE THI KHANH');
  });
});

describe('expiryFitsBirth', () => {
  it('accepts the birthday at each age a card ends', () => {
    for (const year of ['2000', '2011', '2026', '2046']) expect(expiryFitsBirth(`${year}-11-02`, '1986-11-02')).toBe(true);
  });

  it('rejects another day, month or age', () => {
    expect(expiryFitsBirth('2026-11-03', '1986-11-02')).toBe(false);
    expect(expiryFitsBirth('2026-12-02', '1986-11-02')).toBe(false);
    expect(expiryFitsBirth('2027-11-02', '1986-11-02')).toBe(false);
  });
});

describe('lawfulExpiry', () => {
  it('puts back a month whose 1 was read as a 4', () => {
    expect(lawfulExpiry('2036-04-03', '2011-01-03')).toBe('2036-01-03');
  });

  it('allows a second misread digit', () => {
    expect(lawfulExpiry('2021-06-28', '1981-09-26')).toBe('2021-09-26');
  });

  it('leaves a date further off alone', () => {
    expect(lawfulExpiry('2021-06-18', '1981-09-26')).toBeUndefined();
  });

  it('never moves a year no card ends in, because only the print can tell the age', () => {
    expect(lawfulExpiry('2036-09-26', '1981-09-26')).toBeUndefined();
    expect(lawfulExpiry('2031-06-26', '1981-09-26')).toBeUndefined();
  });

  it('skips a birthday that year does not have', () => {
    expect(lawfulExpiry('2025-02-28', '2000-02-29')).toBeUndefined();
    expect(lawfulExpiry('2040-02-28', '2000-02-29')).toBe('2040-02-29');
  });
});

describe('nameFromLines', () => {
  const word = (text: string, x0: number, confidence = 90) => ({ text, confidence, bbox: { x0, y0: 100, x1: x0 + 60, y1: 130 } });
  const label: OcrLine = { text: 'Họ và tên / Full name:', words: [word('Họ', 0), word('và', 70)] };
  const page = (...lines: OcrLine[]) => [label, ...lines];
  const line = (...words: ReturnType<typeof word>[]): OcrLine => ({ text: words.map(w => w.text).join(' '), words });

  it('reads the line under the label', () => {
    expect(nameFromLines(page(line(word('HỒ', 0), word('TRỌNG', 70), word('VỸ', 140))))).toBe('HỒ TRỌNG VỸ');
  });

  it('drops noise after the name that the engine doubts', () => {
    expect(nameFromLines(page(line(word('HỒ', 0), word('TRỌNG', 70), word('VỸ', 140), word('AC', 210, 12))))).toBe('HỒ TRỌNG VỸ');
  });

  it('drops confident noise far from the name', () => {
    expect(nameFromLines(page(line(word('HỒ', 0), word('TRỌNG', 70), word('VỸ', 140), word('AC', 500, 80))))).toBe('HỒ TRỌNG VỸ');
  });

  it('keeps the words of a short real name', () => {
    expect(nameFromLines(page(line(word('LÊ', 0, 48), word('AN', 70, 60))))).toBe('LÊ AN');
  });

  it('skips a line of noise under the label', () => {
    expect(nameFromLines(page(line(word('DQIDO', 0, 5), word('S', 70, 8)), line(word('VŨ', 0), word('VĂN', 70), word('AN', 140))))).toBe('VŨ VĂN AN');
  });

  it('finds the new card label', () => {
    const newLabel: OcrLine = { text: 'Họ, chữ đệm và tên khai sinh / Surname, given names:', words: [] };
    expect(nameFromLines([newLabel, line(word('VŨ', 0), word('VĂN', 70))])).toBe('VŨ VĂN');
    expect(nameFromLines([{ text: 'Surnarne, given names:', words: [] }, line(word('VŨ', 0), word('VĂN', 70))])).toBe('VŨ VĂN');
  });

  it('reads no name without a label', () => {
    expect(nameFromLines([line(word('VŨ', 0), word('VĂN', 70))])).toBeUndefined();
  });

  it('is what parseCardText uses when the engine gives its lines', () => {
    expect(parseCardText('Full name:\nDQIDO S', TODAY, page(line(word('DQIDO', 0, 5), word('S', 70, 8)))).name).toBeUndefined();
    expect(parseCardText('Full name:\nDQIDO SA', TODAY).name).toBe('DQIDO SA');
  });
});

describe('numberFitsBirth', () => {
  it('follows the century code in the fourth digit', () => {
    expect(numberFitsBirth('076081109230', '1981-09-26')).toBe(true);
    expect(numberFitsBirth('076181109230', '1981-09-26')).toBe(true);
    expect(numberFitsBirth('076204109230', '2004-09-26')).toBe(true);
    expect(numberFitsBirth('076304109230', '2004-09-26')).toBe(true);
  });

  it('notices another year or century', () => {
    expect(numberFitsBirth('076082109230', '1981-09-26')).toBe(false);
    expect(numberFitsBirth('076281109230', '1981-09-26')).toBe(false);
  });
});

describe('nameMatch', () => {
  it('ignores case, accents and spacing', () => {
    expect(nameMatch('Bùi Quốc  Yến', 'BUI QUOC YEN')).toBe('same');
    expect(nameMatch('Đặng Văn An', 'ĐẶNG VĂN AN')).toBe('same');
  });

  it('calls a stray letter near, not different', () => {
    expect(nameMatch('Trần Văn Bình', 'TRẦÀN VĂN BÌNH')).toBe('near');
    expect(nameMatch('Phan Trọng Xuân Yến', 'PHAN TRỌNG XUÂN VYÉN')).toBe('near');
  });

  it('calls another name different', () => {
    expect(nameMatch('Nguyễn Văn An', 'LÊ THỊ HƯƠNG')).toBe('different');
  });

  it('calls a short tail after the name near', () => {
    expect(nameMatch('Hồ Trọng Vỹ', 'HỒ TRỌNG VỸ AC')).toBe('near');
  });

  it('does not let a longer name pass as a tail', () => {
    expect(nameMatch('Hồ Trọng', 'HỒ TRỌNG VỸ ANH')).toBe('different');
  });
});

describe('combineReads', () => {
  const qr = { number: '076081109230', name: 'BÙI QUỐC YẾN', dob: '1981-09-26' };
  const mrz = { number: '076081109230', dob: '1981-09-26', expiry: '2037-09-26' };
  const text = { number: '076081109230', name: 'BÙI QUỐC YÉN', dob: '1981-09-26', expiry: '2037-09-26' };

  it('prefers the QR, then the MRZ, then the printed text', () => {
    const read = combineReads(qr, mrz, text);
    expect(read.name).toEqual({ value: 'BÙI QUỐC YẾN', source: 'qr' });
    expect(read.expiry).toEqual({ value: '2037-09-26', source: 'mrz' });
    expect(combineReads(undefined, {}, text).number).toEqual({ value: '076081109230', source: 'text' });
  });

  it('leaves out what nothing read', () => {
    expect(combineReads(undefined, {}, {})).toEqual({ noExpiry: false, expiryDoubtful: false, printDiffers: false });
  });

  it('raises the hint when the print differs from the QR', () => {
    expect(combineReads(qr, {}, { ...text, number: '076081109231' }).printDiffers).toBe(true);
    expect(combineReads(qr, { ...mrz, dob: '1981-09-27' }, text).printDiffers).toBe(true);
    expect(combineReads(qr, mrz, text).printDiffers).toBe(false);
  });

  it('does not compare a name, which OCR rarely gets exact', () => {
    expect(combineReads(qr, {}, { ...text, name: 'BUI QUOC YEN' }).printDiffers).toBe(false);
  });

  it('cuts what follows the name on the MRZ, and keeps the accents of the print', () => {
    const read = combineReads(undefined, { latinName: 'HO TRONG VY' }, { name: 'HỒ TRỌNG VỸ AC' });
    expect(read.name).toEqual({ value: 'HỒ TRỌNG VỸ', source: 'text' });
  });

  it('keeps the printed name when the MRZ names someone else', () => {
    expect(combineReads(undefined, { latinName: 'LE VAN AN' }, { name: 'HỒ TRỌNG VỸ AC' }).name?.value).toBe('HỒ TRỌNG VỸ AC');
  });

  it('does not show the MRZ name, which has neither accents nor a check digit', () => {
    expect(combineReads(undefined, { latinName: 'HO TRONG VY' }, {}).name).toBeUndefined();
  });

  it('trusts a card that never expires over a date read from the print', () => {
    const read = combineReads(undefined, { noExpiry: true, dob: '1944-07-02' }, { expiry: '2099-12-31' });
    expect(read.noExpiry).toBe(true);
    expect(read.expiry).toBeUndefined();
    expect(read.expiryDoubtful).toBe(false);
  });

  it('doubts a printed expiry that is no birthday of the holder', () => {
    const number = '076081109230';
    expect(combineReads(undefined, {}, { number, dob: '1981-09-26', expiry: '2036-09-26' }).expiryDoubtful).toBe(true);
    expect(combineReads(undefined, {}, { number, dob: '1981-09-26', expiry: '2021-09-26' }).expiryDoubtful).toBe(false);
  });

  it('replaces a misread expiry with the birthday it stands for, and keeps what the print said', () => {
    const read = combineReads(qr, {}, { ...text, expiry: '2021-06-26' });
    expect(read.expiry).toEqual({ value: '2021-09-26', source: 'rule' });
    expect(read.printedExpiry).toBe('2021-06-26');
    expect(read.expiryDoubtful).toBe(false);
  });

  it('trusts a birth date from the MRZ for that', () => {
    const read = combineReads(undefined, { dob: '1981-09-26' }, { number: '076081109230', expiry: '2021-06-26' });
    expect(read.expiry?.source).toBe('rule');
  });

  it('trusts a printed birth date for that only when it fits the number', () => {
    const number = '076081109230';
    expect(combineReads(undefined, {}, { number, dob: '1981-09-26', expiry: '2021-06-26' }).expiry?.source).toBe('rule');
    const read = combineReads(undefined, {}, { number, dob: '1982-09-26', expiry: '2022-06-26' });
    expect(read.expiry).toEqual({ value: '2022-06-26', source: 'text' });
    expect(read.printedExpiry).toBeUndefined();
    expect(read.expiryDoubtful).toBe(true);
  });

  it('leaves a date that fits, and says nothing about the print', () => {
    const read = combineReads(qr, {}, { ...text, expiry: '2021-09-26' });
    expect(read.expiry).toEqual({ value: '2021-09-26', source: 'text' });
    expect(read.printedExpiry).toBeUndefined();
  });

  it('still doubts a date too far from any birthday', () => {
    const read = combineReads(qr, {}, { ...text, expiry: '2021-06-18' });
    expect(read.expiry).toEqual({ value: '2021-06-18', source: 'text' });
    expect(read.expiryDoubtful).toBe(true);
  });

  it('does not doubt a date whose check digit passed', () => {
    expect(combineReads(undefined, { expiry: '2036-09-26' }, { number: '076081109230', dob: '1981-09-26' }).expiryDoubtful).toBe(false);
  });

  it('cannot doubt an expiry without an ID number or a birth date', () => {
    expect(combineReads(undefined, {}, { dob: '1981-09-26', expiry: '2036-09-26' }).expiryDoubtful).toBe(false);
    expect(combineReads(undefined, {}, { number: '076081109230', expiry: '2036-09-26' }).expiryDoubtful).toBe(false);
  });

  it('settles a misread that passed the check digit with the birth year in the number', () => {
    const read = combineReads(undefined, { dob: '1962-02-23' }, { number: '013084948603', dob: '1984-02-23' });
    expect(read.dob).toEqual({ value: '1984-02-23', source: 'text' });
  });

  it('keeps the MRZ date when the print does not fit either', () => {
    const read = combineReads(undefined, { dob: '1962-02-23' }, { number: '013084948603', dob: '1970-02-23' });
    expect(read.dob).toEqual({ value: '1962-02-23', source: 'mrz' });
  });
});

describe('mergeReads', () => {
  const number = '076081109230';

  it('fills each field from whichever pass found it', () => {
    expect(mergeReads([{ number, dob: '1981-09-26' }, { name: 'BÙI QUỐC YẾN', expiry: '2037-09-26' }])).toEqual({ number, name: 'BÙI QUỐC YẾN', dob: '1981-09-26', expiry: '2037-09-26' });
  });

  it('takes the number and date that agree over a misread seen first', () => {
    const read = mergeReads([{ number: '076071109230', dob: '1981-09-26' }, { number, dob: '1931-09-26' }]);
    expect(read).toMatchObject({ number, dob: '1981-09-26' });
  });

  it('goes by majority when nothing agrees', () => {
    expect(mergeReads([{ expiry: '2037-09-26' }, { expiry: '2031-09-26' }, { expiry: '2031-09-26' }]).expiry).toBe('2031-09-26');
    expect(mergeReads([{ number: '111111111111' }, { number: '222222222222' }]).number).toBe('111111111111');
  });

  it('counts the same name with other accents as one', () => {
    const read = mergeReads([{ name: 'LÊ VĂN AN' }, { name: 'BÙI QUỐC YẾN' }, { name: 'BUI QUOC YEN' }]);
    expect(read.name).toBe('BÙI QUỐC YẾN');
  });

  it('stays empty when no pass found anything', () => {
    expect(mergeReads([{}, {}])).toEqual({});
  });

  it('takes an expiry that fits the birth date over a more frequent one', () => {
    const read = mergeReads([{ dob: '1981-09-26', expiry: '2036-09-26' }, { expiry: '2036-09-26' }, { expiry: '2021-09-26' }]);
    expect(read.expiry).toBe('2021-09-26');
  });

  it('keeps a card that never expires', () => {
    expect(mergeReads([{ number }, { noExpiry: true }]).noExpiry).toBe(true);
  });
});

describe('readIsComplete', () => {
  const read = { number: '076081109230', name: 'BÙI QUỐC YẾN', dob: '1981-09-26', expiry: '2021-09-26' };
  const qr = { number: read.number, name: read.name, dob: read.dob };
  const done = (text: CardRead, card?: CardRead, mrz: CardRead = {}) => readIsComplete(combineReads(card, mrz, text));

  it('needs every field', () => {
    expect(done(read)).toBe(true);
    expect(done({ ...read, expiry: undefined })).toBe(false);
  });

  it('keeps reading when the number and birth date disagree', () => {
    expect(done({ ...read, dob: '1982-09-26' })).toBe(false);
  });

  it('keeps reading when the expiry does not fit the birth date', () => {
    expect(done({ ...read, expiry: '2037-09-26' })).toBe(false);
  });

  it('is done without an expiry on a card that never expires', () => {
    expect(done({ ...read, expiry: undefined, noExpiry: true })).toBe(true);
  });

  it('counts what the QR and the MRZ already gave', () => {
    expect(done({ expiry: read.expiry }, qr)).toBe(true);
    expect(done({}, qr, { expiry: '2041-09-26' })).toBe(true);
    expect(done({}, qr)).toBe(false);
  });

  it('is done once the birthday rule has settled a misread expiry', () => {
    expect(done({ ...read, expiry: '2021-06-26' })).toBe(true);
  });

  it('keeps reading while the print differs from the QR', () => {
    expect(done({ ...read, number: '076071109230' }, qr)).toBe(false);
  });
});

describe('removeBackground', () => {
  const WIDTH = 120;
  const HEIGHT = 120;
  const page = (paint: (x: number, y: number) => [number, number, number]) => {
    const rgba = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        rgba.set([...paint(x, y), 255], (y * WIDTH + x) * 4);
      }
    }
    return rgba;
  };
  const at = (rgba: Uint8ClampedArray, x: number, y: number) => rgba[(y * WIDTH + x) * 4];
  const text = (x: number, y: number) => x >= 40 && x < 80 && y >= 55 && y < 65;

  it('keeps dark text and drops a paler pattern behind it', () => {
    const rgba = page((x, y) => (text(x, y) ? [20, 20, 20] : y % 6 === 0 ? [170, 160, 130] : [245, 238, 215]));
    removeBackground(rgba, WIDTH, HEIGHT);
    expect(at(rgba, 60, 60)).toBe(0);
    expect(at(rgba, 60, 30)).toBe(255);
    expect(at(rgba, 60, 31)).toBe(255);
  });

  it('keeps red print, as card numbers are', () => {
    const rgba = page((x, y) => (text(x, y) ? [190, 30, 25] : [245, 238, 215]));
    removeBackground(rgba, WIDTH, HEIGHT);
    expect(at(rgba, 60, 60)).toBe(0);
  });

  it('keeps text in both the dark and the bright corner of an unevenly lit photo', () => {
    const light = (x: number) => 0.35 + (0.65 * x) / WIDTH;
    const rgba = page((x, y) => {
      const value = (x % 40 < 20 && y >= 55 && y < 65 ? 25 : 245) * light(x);
      return [value, value, value];
    });
    removeBackground(rgba, WIDTH, HEIGHT);
    expect(at(rgba, 5, 60)).toBe(0);
    expect(at(rgba, 110, 60)).toBe(255);
    expect(at(rgba, 85, 60)).toBe(0);
  });

  it('leaves a blank page blank and the alpha channel alone', () => {
    const rgba = page(() => [200, 200, 200]);
    removeBackground(rgba, WIDTH, HEIGHT);
    expect(at(rgba, 60, 60)).toBe(255);
    expect(rgba[3]).toBe(255);
  });
});

describe('enhanceForOcr', () => {
  it('turns the photo gray and stretches a dull range to full contrast', () => {
    const rgba = new Uint8ClampedArray(400);
    for (let i = 0; i < 100; i++) rgba.fill(i < 50 ? 100 : 150, i * 4, i * 4 + 3);
    enhanceForOcr(rgba);
    expect([rgba[0], rgba[1], rgba[2]]).toEqual([0, 0, 0]);
    expect([rgba[396], rgba[397], rgba[398]]).toEqual([255, 255, 255]);
  });

  it('survives a photo of one color', () => {
    const rgba = new Uint8ClampedArray(40).fill(90);
    expect(() => enhanceForOcr(rgba)).not.toThrow();
  });
});
