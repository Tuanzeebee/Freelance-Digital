import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Session } from '../../../lib/session';
import ClientLayout from './ClientLayout';

const m=vi.hoisted(()=>({session:null as Session|null,restore:vi.fn()}));
vi.mock('../../../lib/session',async original=>({
 ...await original<typeof import('../../../lib/session')>(),
 getSession:()=>m.session,restoreSession:()=>m.restore(),logout:vi.fn(),
}));
vi.mock('motion/react',async original=>{
 const motion=await original<typeof import('motion/react')>();
 return {...motion,useScroll:()=>({scrollYProgress:motion.motionValue(0)}),useSpring:(value:unknown)=>value};
});
vi.mock('./Header',()=>({default:()=>null}));
vi.mock('../workspace/DashboardHeader',()=>({default:()=>null}));
vi.mock('../auth/AuthView',()=>({default:()=> <div role="dialog" aria-label="Đăng nhập"/>,toAuthUserData:vi.fn()}));
vi.mock('../workspace/DashboardView',()=>({default:(p:{initialUserRole:string;initialActiveSidebar:string})=><div data-testid="dashboard">{p.initialUserRole}:{p.initialActiveSidebar}</div>}));
vi.mock('../landing/StatTicker',()=>({default:()=>null}));
vi.mock('../landing/PartnersSection',()=>({default:()=>null}));
vi.mock('../landing/HowItWorksSection',()=>({default:()=>null}));
vi.mock('../landing/ShowcaseSection',()=>({default:()=>null}));
vi.mock('../landing/TrustSection',()=>({default:()=>null}));
vi.mock('../landing/ReviewsSection',()=>({default:()=>null}));
vi.mock('../landing/MetricsSection',()=>({default:()=>null}));
vi.mock('../landing/Footer',()=>({default:()=>null}));

const session=(role:string):Session=>({accountId:'self',email:'',displayName:'Real User',roles:[role],wallets:[],createdAt:Date.now()});
beforeEach(()=>{
 m.session=null;m.restore.mockReset().mockImplementation(async()=>m.session);
 window.history.replaceState(null,'','/');localStorage.clear();vi.spyOn(window,'scrollTo').mockImplementation(()=>{});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();localStorage.clear();window.history.replaceState(null,'','/');});
describe('homepage Get started',()=>{
 it('opens the existing login popup when signed out',async()=>{
  render(<ClientLayout/>);fireEvent.click(screen.getByRole('link',{name:/Bắt đầu ngay/}));
  expect(await screen.findByRole('dialog',{name:'Đăng nhập'})).toBeTruthy();
  expect(screen.queryByTestId('dashboard')).toBeNull();
 });
 it('does not trust a stale display profile as an authenticated session',async()=>{
  localStorage.setItem('prova_auth_user',JSON.stringify({fullName:'Old Account',role:'freelancer'}));
  render(<ClientLayout/>);fireEvent.click(screen.getByRole('link',{name:/Bắt đầu ngay/}));
  expect(await screen.findByRole('dialog',{name:'Đăng nhập'})).toBeTruthy();
  expect(screen.queryByTestId('dashboard')).toBeNull();
 });
 it.each([['CLIENT','client:post-job'],['FREELANCER','freelancer:job-recommendations'],['ADMIN','admin:verify']])('opens the dashboard for %s without another login or onboarding',async(role,target)=>{
  m.session=session(role);render(<ClientLayout/>);
  fireEvent.click(screen.getByRole('link',{name:/Bắt đầu ngay/}));
  expect((await screen.findByTestId('dashboard')).textContent).toBe(target);
  expect(screen.queryByRole('dialog',{name:'Đăng nhập'})).toBeNull();
 });
 it('waits for session restoration before deciding whether to ask for login',async()=>{
  let complete!:(value:Session|null)=>void;
  m.restore.mockReturnValue(new Promise<Session|null>(resolve=>{complete=resolve;}));
  render(<ClientLayout/>);fireEvent.click(screen.getByRole('link',{name:/Bắt đầu ngay/}));
  expect(screen.queryByRole('dialog',{name:'Đăng nhập'})).toBeNull();
  await act(async()=>{m.session=session('CLIENT');complete(m.session);});
  expect((await screen.findByTestId('dashboard')).textContent).toBe('client:post-job');
  expect(screen.queryByRole('dialog',{name:'Đăng nhập'})).toBeNull();
 });
});

describe('back from the wallet install guide reload (?wallet=)',()=>{
 it('reopens the sign-in popup over the same page when signed out',async()=>{
  window.history.replaceState(null,'','/?v=pricing&wallet=okx');
  render(<ClientLayout/>);
  expect(await screen.findByRole('dialog',{name:'Đăng nhập'})).toBeTruthy();
  expect(new URLSearchParams(window.location.search).get('v')).toBe('pricing');
 });
 it('only drops the request when already signed in',async()=>{
  m.session=session('CLIENT');
  window.history.replaceState(null,'','/?wallet=okx');
  render(<ClientLayout/>);
  await act(async()=>{});
  expect(new URLSearchParams(window.location.search).has('wallet')).toBe(false);
  expect(screen.queryByRole('dialog',{name:'Đăng nhập'})).toBeNull();
 });
 it('ignores an unknown wallet id',async()=>{
  window.history.replaceState(null,'','/?wallet=phantom');
  render(<ClientLayout/>);
  await act(async()=>{});
  expect(screen.queryByRole('dialog',{name:'Đăng nhập'})).toBeNull();
 });
});
