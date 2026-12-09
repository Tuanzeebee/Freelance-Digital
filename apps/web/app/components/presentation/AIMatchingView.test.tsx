import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

import AIMatchingView from './AIMatchingView';

afterEach(cleanup);

describe('AIMatchingView', () => {
  it('TestAIMatchingView_SampleRates_InVND_LabelledIllustrative', () => {
    render(<AIMatchingView lang="VN" theme="light" />);
    expect(screen.queryByText(/USDC/)).toBeNull();
    expect(screen.getAllByText(/^Từ .*₫\/giờ$/)).toHaveLength(3);
    expect(screen.getByText('Ví dụ minh hoạ')).toBeTruthy();
  });
});
