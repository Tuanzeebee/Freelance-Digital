import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ProfileOverviewPanel, { RECENT_ACTIVITIES } from './ProfileOverviewPanel';
import { api } from '../../../lib/api';
import { formatProfileMoney } from '../../../lib/profile';
vi.mock('../../../lib/api', async original => ({ ...await original<typeof import('../../../lib/api')>(), api: vi.fn() }));
const empty = { rating_average:'0',review_count:0,completed_projects:0,nfts_owned:0,linked_wallets:1,totp_enabled:false,reputation_score:null,reputation_method:'verified_review_average_x20',reputation_history:[],earnings:[],unknown_earnings:0,activities:[] };
beforeEach(()=>vi.resetAllMocks());afterEach(cleanup);
const mount=(props: Partial<React.ComponentProps<typeof ProfileOverviewPanel>> = {})=>render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><ProfileOverviewPanel account="me" lang="EN" onOpen={vi.fn()} {...props}/></QueryClientProvider>);
describe('profile statistics and history',()=>{
 it('shows only the recognized linked wallet brands in the overview',async()=>{
  vi.mocked(api).mockResolvedValue({...empty,linked_wallets:3});
  mount({walletBrands:{'0x1':'metamask','0x2':'okx','0x3':'metamask'}});
  const setup=await screen.findByRole('region',{name:'Profile setup'});
  expect(within(setup).getAllByRole('img',{name:'MetaMask'})).toHaveLength(1);
  expect(within(setup).getByRole('img',{name:'OKX Wallet'})).toBeTruthy();
  expect(within(setup).queryByRole('img',{name:'Core'})).toBeNull();
  expect(within(setup).getByText('3 Web3 Wallets')).toBeTruthy();
  expect(within(setup).queryByRole('img',{name:'Web3 wallet'})).toBeNull();
 });
 it('gives every linked wallet an icon: embedded, and a generic one while a type is unknown',async()=>{
  vi.mocked(api).mockResolvedValue({...empty,linked_wallets:3});
  mount({walletBrands:{'0x1':'core','0x2':'embedded'}});
  const setup=await screen.findByRole('region',{name:'Profile setup'});
  expect(within(setup).getByRole('img',{name:'Core'})).toBeTruthy();
  expect(within(setup).getByRole('img',{name:'Privy Embedded'})).toBeTruthy();
  expect(within(setup).getByTitle('Web3 wallet, type unknown')).toBeTruthy();
  expect(within(setup).getByText('Core, Privy Embedded')).toBeTruthy();
 });
 it('keeps reputation and history visible for a new account without inventing samples',async()=>{
  vi.mocked(api).mockResolvedValue(empty);mount();
  await screen.findByText('Not enough data');expect(screen.getByText('Activity history')).toBeTruthy();expect(screen.getByText('No activity yet.')).toBeTruthy();
  expect(screen.getByText('No skills added yet.')).toBeTruthy();
  expect(screen.getByText('2FA not enabled')).toBeTruthy();
  expect(screen.queryByRole('img', { name: 'Reputation history' })).toBeNull();
 });
 it('loads older real activities and shows exact per-currency earnings',async()=>{
  vi.mocked(api).mockResolvedValueOnce({...empty,reputation_score:90,review_count:1,rating_average:'4.5',earnings:[{currency:'AVAX_WEI',amount:'1234567890123456789'}],activities:[{id:'a',kind:'review.received',title:'Real review',at:'2026-10-25T00:00:00Z'}],next_cursor:'next'}).mockResolvedValueOnce({...empty,activities:[{id:'b',kind:'PROFILE_UPDATED',title:'',at:'2026-10-24T00:00:00Z'}]});
  mount();await screen.findByText('90/100');expect(screen.getByText('1.234567890123456789 AVAX')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:/View all activity/}));
  const dialog=screen.getByRole('dialog',{name:'Activity history'});
  fireEvent.click(within(dialog).getByText('Load older activity'));await within(dialog).findByText('Profile updated');expect(within(dialog).getByText('Real review')).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button',{name:'Close'}));expect(screen.queryByRole('dialog')).toBeNull();
 });
 it('lists only the latest activities on the card and the rest in the history dialog',async()=>{
  const activities=Array.from({length:6},(_,i)=>({id:'a'+i,kind:'review.received',title:'Event '+i,at:`2026-10-2${i}T00:00:00Z`}));
  vi.mocked(api).mockResolvedValue({...empty,activities});
  mount();await screen.findByText('Event 0');
  expect(screen.getAllByText(/^Event \d$/)).toHaveLength(RECENT_ACTIVITIES);expect(screen.queryByText('Event 5')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:/View all activity/}));
  expect(within(screen.getByRole('dialog',{name:'Activity history'})).getAllByText(/^Event \d$/)).toHaveLength(6);
 });
 it('hides the view-all button when every activity already fits on the card',async()=>{
  vi.mocked(api).mockResolvedValue({...empty,activities:[{id:'a',kind:'review.received',title:'Only one',at:'2026-10-25T00:00:00Z'}]});
  mount();await screen.findByText('Only one');expect(screen.queryByRole('button',{name:/View all activity/})).toBeNull();
 });
 it('never rounds blockchain amounts through floating point',()=>{
  expect(formatProfileMoney('AVAX_WEI','1')).toBe('0.000000000000000001 AVAX');
  expect(formatProfileMoney('VND','9007199254740993123')).toBe('9,007,199,254,740,993,123 VND');
 });
 it('restores all four setup cards with real status, skill counts and working destinations',async()=>{
  const onOpen=vi.fn();
  vi.mocked(api).mockResolvedValue({...empty,linked_wallets:2,totp_enabled:true});
  mount({onOpen,skills:['React','Solidity'],kycStatus:'pending'});
  const setup=await screen.findByRole('region',{name:'Profile setup'});
  expect(within(setup).getByText('2 Web3 Wallets')).toBeTruthy();
  expect(within(setup).getByText('2FA enabled')).toBeTruthy();
  expect(within(setup).getByText('KYC under review')).toBeTruthy();
  expect(within(setup).getByText('2 Skill Tags')).toBeTruthy();
  expect(within(setup).queryByText('KYC verified')).toBeNull();
  const actions=within(setup).getAllByRole('button');
  actions.forEach(button=>fireEvent.click(button));
  expect(onOpen.mock.calls.map(([tab])=>tab)).toEqual(['wallets','security','kyc','skills']);
  fireEvent.click(screen.getByRole('button',{name:'Manage Skill Tags'}));
  fireEvent.click(screen.getByRole('button',{name:'Add Skill'}));
  expect(onOpen).toHaveBeenLastCalledWith('skills');
  expect(screen.getByText('React')).toBeTruthy();
 });
 it('draws only real reputation history and links only supported verified transaction references',async()=>{
  const tx='0x'+'a'.repeat(64);
  vi.mocked(api).mockResolvedValue({...empty,reputation_score:80,reputation_history:[{at:'2026-10-25T00:00:00Z',score:80}],activities:[
   {id:'real',kind:'escrow.completed',title:'Real Escrow',at:'2026-10-25T00:00:00Z',chain_id:43113,tx_hash:tx},
   {id:'unknown',kind:'PROFILE_UPDATED',title:'Profile change',at:'2026-10-24T00:00:00Z',chain_id:1,tx_hash:tx},
  ]});
  mount();
  const chart=await screen.findByRole('img',{name:'Reputation history'});
  expect(chart.querySelectorAll('circle')).toHaveLength(1);
  expect(screen.getByRole('link',{name:'View transaction'}).getAttribute('href')).toBe('https://testnet.snowtrace.io/tx/'+tx);
  expect(screen.getAllByRole('link')).toHaveLength(1);
  expect(screen.queryByText('Top Rated Freelancer')).toBeNull();
 });
});
