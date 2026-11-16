import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { AssistInput } from '@/lib/assist';
import { blankDrafts, type LicenseDrafts } from '@/lib/licenses';

const h = vi.hoisted(() => ({ recommend: vi.fn() }));
vi.mock('@/lib/assist', async (original) => ({ ...(await original<typeof import('@/lib/assist')>()), recommendPrice: h.recommend }));
vi.mock('@/lib/rate', () => ({ useAvaxVndRate: () => ({ data: { vndPerAvax: 500000 } }) }));
vi.mock('../billing/AiConfirmDialog', () => ({ default: () => null }));

import { LicensesEditor } from './LicensesEditor';

const ASSIST: AssistInput = { lang: 'VN', title: 'Bộ dashboard Next.js', asset_type: 'source_code', category: 'web', tags: [] };

function Harness({ onDrafts, assist }: { onDrafts: (d: LicenseDrafts) => void; assist?: AssistInput }) {
  const [d, setD] = useState(blankDrafts());
  return <LicensesEditor lang="VN" value={d} onChange={(x) => { setD(x); onDrafts(x); }} warranty={false} onWarranty={() => {}} assist={assist} />;
}

describe('LicensesEditor AI price (ADR-050)', () => {
  afterEach(cleanup);

  it('suggests a price for the tier being edited and puts it in the dialog', async () => {
    h.recommend.mockReset().mockResolvedValue({
      tiers: [{ id: 'economy', vnd: 3_000_000 }, { id: 'recommended', vnd: 4_000_000 }, { id: 'premium', vnd: 6_000_000 }],
      factors: [], confidence: 80,
    });
    const onDrafts = vi.fn();
    render(<Harness onDrafts={onDrafts} assist={ASSIST} />);
    fireEvent.click(screen.getByRole('button', { name: /^Mở rộng/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Gợi ý giá' }));
    await waitFor(() => expect(h.recommend).toHaveBeenCalledWith({ ...ASSIST, license: 'extended' }));
    fireEvent.click(await screen.findByRole('radio', { name: /6\.000\.000/ }));
    fireEvent.click(screen.getByRole('button', { name: /Áp dụng mức giá này/ }));
    expect((screen.getByLabelText(/^Giá \(VND\)/) as HTMLInputElement).value).toBe('6.000.000');
    expect((screen.getByLabelText(/^Giá \(AVAX\)/) as HTMLInputElement).value).toBe('12');
    fireEvent.click(screen.getByRole('button', { name: 'Bán gói này' }));
    expect(onDrafts).toHaveBeenLastCalledWith(expect.objectContaining({
      extended: expect.objectContaining({ on: true, price_vnd: '6.000.000', price_avax: '12' }),
    }));
  });

  it('shows no suggestion without asset details', () => {
    render(<Harness onDrafts={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /^Cá nhân/ }));
    expect(screen.queryByRole('button', { name: 'Gợi ý giá' })).toBeNull();
  });
});
