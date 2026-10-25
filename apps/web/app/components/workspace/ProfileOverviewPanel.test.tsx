import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ProfileOverviewPanel from './ProfileOverviewPanel';
import { api } from '../../../lib/api';
import { formatProfileMoney } from '../../../lib/profile';
vi.mock('../../../lib/api', async original => ({ ...await original<typeof import('../../../lib/api')>(), api: vi.fn() }));
const empty = { rating_average:'0',review_count:0,completed_projects:0,nfts_owned:0,linked_wallets:1,totp_enabled:false,reputation_score:null,reputation_method:'verified_review_average_x20',reputation_history:[],earnings:[],unknown_earnings:0,activities:[] };
beforeEach(()=>vi.clearAllMocks());afterEach(cleanup);
const mount=()=>render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><ProfileOverviewPanel account="me" lang="EN" onOpen={vi.fn()}/></QueryClientProvider>);
describe('profile statistics and history',()=>{
 it('keeps reputation and history visible for a new account without inventing samples',async()=>{
  vi.mocked(api).mockResolvedValue(empty);mount();
  await screen.findByText('Not enough data');expect(screen.getByText('Activity history')).toBeTruthy();expect(screen.getByText('No activity yet.')).toBeTruthy();
 });
 it('loads older real activities and shows exact per-currency earnings',async()=>{
  vi.mocked(api).mockResolvedValueOnce({...empty,reputation_score:90,review_count:1,rating_average:'4.5',earnings:[{currency:'AVAX_WEI',amount:'1234567890123456789'}],activities:[{id:'a',kind:'review.received',title:'Real review',at:'2026-10-25T00:00:00Z'}],next_cursor:'next'}).mockResolvedValueOnce({...empty,activities:[{id:'b',kind:'PROFILE_UPDATED',title:'',at:'2026-10-24T00:00:00Z'}]});
  mount();await screen.findByText('90/100');expect(screen.getByText('1.234567890123456789 AVAX')).toBeTruthy();
  fireEvent.click(screen.getByText('Load older activity'));await screen.findByText('Profile updated');expect(screen.getByText('Real review')).toBeTruthy();
 });
 it('never rounds blockchain amounts through floating point',()=>{
  expect(formatProfileMoney('AVAX_WEI','1')).toBe('0.000000000000000001 AVAX');
  expect(formatProfileMoney('VND','9007199254740993123')).toBe('9,007,199,254,740,993,123 VND');
 });
});
