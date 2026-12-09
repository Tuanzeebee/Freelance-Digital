// Test fixtures for the billing screens: the catalog the server seeds (ADR-048 D15) and a QueryClient.
import React from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { BillingMe, Catalog } from '@/lib/billing';

export const catalog: Catalog = {
  plans: [
    { code: 'free', price_vnd: 0, intro_price_vnd: null, period_days: 30, project_limit: 3, kyc_bonus_slots: 2, profile_bonus_slots: 1, period_credits: 50 },
    { code: 'plus', price_vnd: 130_000, intro_price_vnd: 26_000, period_days: 30, project_limit: 10, kyc_bonus_slots: 0, profile_bonus_slots: 0, period_credits: 300 },
    { code: 'pro', price_vnd: 520_000, intro_price_vnd: null, period_days: 30, project_limit: null, kyc_bonus_slots: 0, profile_bonus_slots: 0, period_credits: 800 },
  ],
  ai_actions: [
    { code: 'asset_description_optimize', short_cost: 10, long_cost: 15, long_threshold_chars: 1000, max_input_chars: 8000 },
    { code: 'job_brief_optimize', short_cost: 10, long_cost: 15, long_threshold_chars: 1000, max_input_chars: 8000 },
    { code: 'job_suggest_deliverables', short_cost: 15, long_cost: 15, long_threshold_chars: 8000, max_input_chars: 8000 },
    { code: 'job_suggest_skills', short_cost: 15, long_cost: 15, long_threshold_chars: 8000, max_input_chars: 8000 },
    { code: 'job_import', short_cost: 50, long_cost: 50, long_threshold_chars: 8000, max_input_chars: 8000 },
    { code: 'asset_draft_fill', short_cost: 50, long_cost: 50, long_threshold_chars: 8000, max_input_chars: 8000 },
  ],
  rails: ['vietqr'],
};

export const wallet = {
  balance: 210, held: 15, period_granted: 300, period_used: 75,
  period_start: '2026-11-14T08:00:00Z', period_end: '2026-12-14T08:00:00Z',
};

export const freeMe: BillingMe = { plan: 'free', subscription: null, project_limit: 3, wallet: { ...wallet, balance: 50, held: 0, period_granted: 50, period_used: 0 }, intro_available: true };

export const plusMe = (over: Partial<NonNullable<BillingMe['subscription']>> = {}): BillingMe => ({
  plan: 'plus',
  project_limit: 10,
  wallet,
  intro_available: false,
  subscription: {
    id: 's1', plan: 'plus', rail: 'vietqr', status: 'active', current_period_start: '2026-11-14T08:00:00Z',
    current_period_end: '2026-12-14T08:00:00Z', grace_ends_at: null, renew: true, ...over,
  },
});

export function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}
