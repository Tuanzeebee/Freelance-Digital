import { describe, expect, it } from 'vitest';

import { canonicalTimezone, COUNTRY_CODES, countryChoices, countryName, formatUtcOffset, localTime, timezoneChoices, utcOffsetMinutes, VN_PROVINCES } from './geo';

describe('countries', () => {
  it('lists every ISO 3166-1 alpha-2 code once', () => {
    expect(COUNTRY_CODES).toHaveLength(249);
    expect(new Set(COUNTRY_CODES).size).toBe(COUNTRY_CODES.length);
    expect(COUNTRY_CODES.every(c => /^[A-Z]{2}$/.test(c))).toBe(true);
  });

  it('names countries in the UI language and puts Vietnam first', () => {
    expect(countryName('VN', 'VN')).toBe('Việt Nam');
    expect(countryName('vn', 'EN')).toBe('Vietnam');
    expect(countryName('', 'EN')).toBe('');
    const choices = countryChoices('EN');
    expect(choices[0]).toEqual({ value: 'VN', label: 'Vietnam', hint: 'VN' });
    expect(choices).toHaveLength(249);
    const rest = choices.slice(1).map(c => c.label);
    expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b, 'en')));
  });
});

describe('Vietnamese provinces', () => {
  it('has the 34 provincial units since July 2025, the six cities first', () => {
    expect(VN_PROVINCES).toHaveLength(34);
    expect(new Set(VN_PROVINCES).size).toBe(34);
    expect(VN_PROVINCES.slice(0, 6)).toEqual(['Hà Nội', 'TP. Hồ Chí Minh', 'Hải Phòng', 'Đà Nẵng', 'Huế', 'Cần Thơ']);
  });
});

describe('timezones', () => {
  const at = new Date('2026-01-15T07:00:00Z');

  it('formats offsets and maps legacy names browsers report', () => {
    expect(formatUtcOffset(420)).toBe('UTC+07:00');
    expect(formatUtcOffset(-210)).toBe('UTC−03:30');
    expect(formatUtcOffset(0)).toBe('UTC+00:00');
    expect(canonicalTimezone('Asia/Saigon')).toBe('Asia/Ho_Chi_Minh');
    expect(canonicalTimezone('Europe/Paris')).toBe('Europe/Paris');
    expect(utcOffsetMinutes('Asia/Ho_Chi_Minh', at)).toBe(420);
    expect(utcOffsetMinutes('Mars/Olympus', at)).toBeUndefined();
  });

  it('offers zones by offset with readable labels, keeping a stored zone', () => {
    const zones = timezoneChoices('Asia/Ho_Chi_Minh', at);
    const hcm = zones.find(z => z.value === 'Asia/Ho_Chi_Minh');
    expect(hcm).toEqual({ value: 'Asia/Ho_Chi_Minh', label: '(UTC+07:00) Ho Chi Minh', hint: 'Asia' });
    expect(zones.some(z => z.value === 'Asia/Saigon')).toBe(false);
    expect(zones.some(z => z.value === 'UTC')).toBe(true);
    const offsets = zones.map(z => utcOffsetMinutes(z.value, at)!);
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
  });

  it('tells the local time in a zone', () => {
    expect(localTime('Asia/Ho_Chi_Minh', 'EN', at)).toBe('14:00');
    expect(localTime('Mars/Olympus', 'EN', at)).toBeUndefined();
  });
});
