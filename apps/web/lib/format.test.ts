import { describe, expect, it } from 'vitest';

import { avaxToVndInput, formatAVAX, formatDay, formatDayTime, formatVND, parseAVAX, parseVND, shortAddress, vndToAvaxInput } from './format';
import { partRanges } from './assets';

describe('format', () => {
  it('writes a date as dd/MM/yyyy, as stored', () => {
    expect(formatDay('1999-02-01')).toBe('01/02/1999');
    expect(formatDay('2099-01-31T00:00:00Z')).toBe('31/01/2099');
  });

  it('writes a time as dd/MM/yyyy HH:mm in local time', () => {
    const local = new Date(2026, 9, 5, 7, 9);
    expect(formatDayTime(local.toISOString())).toBe('05/10/2026 07:09');
  });

  it('formats VND without decimals', () => {
    expect(formatVND(250000).replace(/\s/g, ' ')).toMatch(/250\.000/);
    expect(formatVND(null)).toBe('—');
  });

  it('formats wei exactly, never through floats', () => {
    expect(formatAVAX('1250000000000000000')).toBe('1.25 AVAX');
    expect(formatAVAX('123456789012345678901234567890')).toBe('123456789012.3456 AVAX');
    expect(formatAVAX('1')).toBe('0 AVAX');
  });

  it('parses AVAX input to a wei string', () => {
    expect(parseAVAX('1.25')).toBe('1250000000000000000');
    expect(parseAVAX('0,5')).toBe('500000000000000000');
    expect(parseAVAX('0.000000000000000001')).toBe('1');
    for (const bad of ['0', '-1', 'abc', '1.0000000000000000001', '1e3', '']) expect(parseAVAX(bad)).toBeNull();
  });

  it('parses VND input', () => {
    expect(parseVND('250.000')).toBe(250000);
    expect(parseVND('199000 ₫')).toBe(199000);
    for (const bad of ['0', '1.5e3', '-5', '']) expect(parseVND(bad)).toBeNull();
  });

  it('suggests the other price from an integer VND/AVAX rate', () => {
    const rate = 600000;
    expect(vndToAvaxInput('300.000', rate)).toBe('0.5');
    expect(vndToAvaxInput('349000', rate)).toBe('0.5817'); // 0.581666… rounded
    expect(vndToAvaxInput('1', rate)).toBe('0.0001'); // never suggests 0
    expect(avaxToVndInput('0.5', rate).replace(/\D/g, '')).toBe('300000');
    expect(avaxToVndInput('0.58', rate).replace(/\D/g, '')).toBe('348000');
    expect(avaxToVndInput('0,0001', rate).replace(/\D/g, '')).toBe('1000'); // rounds to ≥ 1.000 ₫
    for (const bad of ['', 'abc', '0']) {
      expect(vndToAvaxInput(bad, rate)).toBe('');
      expect(avaxToVndInput(bad, rate)).toBe('');
    }
    expect(vndToAvaxInput('300000', 0)).toBe('');
  });

  it('shortens addresses', () => {
    expect(shortAddress('0x70997970C51812dc3A010C7d01b50e0d17dc79C8')).toBe('0x7099…79C8');
  });
});

describe('partRanges', () => {
  it('splits into 16MB parts covering every byte once', () => {
    const size = 40 * 1024 * 1024 + 7;
    const parts = partRanges(size, 16 << 20);
    expect(parts.map((p) => p.n)).toEqual([1, 2, 3]);
    expect(parts[0].start).toBe(0);
    expect(parts[2].end).toBe(size);
    parts.slice(1).forEach((p, i) => expect(p.start).toBe(parts[i].end));
  });

  it('single small file is one part', () => {
    expect(partRanges(5, 16 << 20)).toEqual([{ n: 1, start: 0, end: 5 }]);
  });
});
