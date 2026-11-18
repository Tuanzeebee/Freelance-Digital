import { describe, expect, it } from 'vitest';

import { payOptions } from './orders';

describe('payOptions', () => {
  it('a sandbox account sees both ways to pay, with only the usable one on', () => {
    expect(payOptions(['evm_escrow'], true)).toEqual([{ id: 'vietqr', enabled: false }, { id: 'wallet', enabled: true }]);
    expect(payOptions(['vietqr'], true)).toEqual([{ id: 'vietqr', enabled: true }, { id: 'wallet', enabled: false }]);
  });

  it('a regular account is not shown a wallet that does not exist for it', () => {
    expect(payOptions(['vietqr'], false)).toEqual([{ id: 'vietqr', enabled: true }]);
  });

  it('the labelled Fuji demo rail counts as a wallet where it is switched on', () => {
    expect(payOptions(['vietqr', 'avalanche_fuji_native'], false)).toEqual([{ id: 'vietqr', enabled: true }, { id: 'wallet', enabled: true }]);
  });
});
