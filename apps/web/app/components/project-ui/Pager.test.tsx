import { describe, expect, it } from 'vitest';

import { pageSlots } from './Pager';

describe('pageSlots', () => {
  it('lists every page up to seven', () => expect(pageSlots(0, 7)).toEqual([0, 1, 2, 3, 4, 5, 6]));
  it('keeps the first, the last and the current one ±1, with gaps between', () => {
    expect(pageSlots(5, 12)).toEqual([0, null, 4, 5, 6, null, 11]);
    expect(pageSlots(0, 12)).toEqual([0, 1, null, 11]);
    expect(pageSlots(11, 12)).toEqual([0, null, 10, 11]);
    expect(pageSlots(2, 12)).toEqual([0, 1, 2, 3, null, 11]);
  });
});
