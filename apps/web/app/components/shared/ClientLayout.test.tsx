import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Session } from '../../../lib/session';
import ClientLayout from './ClientLayout';
import workspaceBackground from '../workspace/workspace-background.module.css';

const m=vi.hoisted(()=>({session:null as Session|null,restore:vi.fn(),complete:vi.fn()}));
vi.mock('../../../lib/session',async original=>({
 ...await original<typeof import('../../../lib/session')>(),
 getSession:()=>m.session,restoreSession:()=>m.restore(),logout:vi.fn(),completeOnboarding:(d:unknown)=>m.complete(d),
}));
vi.mock('motion/react',async original=>{
 const motion=await original<typeof import('motion/react')>();
 return {...motion,useScroll:()=>({scrollYProgress:motion.motionValue(0)}),useSpring:(value:unknown)=>value};
});
vi.mock('./Header',()=>({default:()=>null}));
vi.mock('../workspace/DashboardHeader',()=>({default:()=>null}));
vi.mock('../auth/AuthView',()=>({default:()=> <div role="dialog" aria-label="Đăng nhập"/>,toAuthUserData:vi.fn()}));
vi.mock('../workspace/DashboardView',()=>({default:(p:{initialUserRole:string;initialActiveSidebar:string})=><div data-testid="dashboard">{p.initialUserRole}:{p.initialActiveSidebar}</div>}));
vi.mock('../admin/AdminWorkspaceView',()=>({default:(p:{initialTab?:string})=><div data-testid="dashboard">admin:{p.initialTab}</div>}));
vi.mock('../landing/StatTicker',()=>({default:()=>null}));
vi.mock('../landing/PartnersSection',()=>({default:()=>null}));
vi.mock('../landing/HowItWorksSection',()=>({default:()=>null}));
vi.mock('../landing/ShowcaseSection',()=>({default:()=>null}));
vi.mock('../landing/TrustSection',()=>({default:()=>null}));
vi.mock('../landing/ReviewsSection',()=>({default:()=>null}));
vi.mock('../landing/MetricsSection',()=>({default:()=>null}));
vi.mock('../landing/Footer',()=>({default:()=>null}));

// A returning account by default; fresh() is one the server has not seen finish the survey.
const session=(role:string):Session=>({accountId:'self',email:'',displayName:'Real User',roles:[role],wallets:[],createdAt:Date.now(),onboardingCompletedAt:Date.now()});
const fresh=(role:string):Session=>({...session(role),onboardingCompletedAt:undefined});
beforeEach(()=>{
 m.session=null;m.restore.mockReset().mockImplementation(async()=>m.session);m.complete.mockReset();
 window.history.replaceState(null,'','/');localStorage.clear();vi.spyOn(window,'scrollTo').mockImplementation(()=>{});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();localStorage.clear();window.history.replaceState(null,'','/');});
describe('homepage Get started',()=>{
 it('keeps the background shell on the hydration-safe application root',()=>{
  const {container}=render(<ClientLayout/>);
  const root=container.querySelector('#prova-root');
  expect(root?.tagName).toBe('SECTION');
  expect(root?.classList.contains(workspaceBackground.shell)).toBe(true);
 });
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
 it.each([['CLIENT','client:post-job'],['FREELANCER','freelancer:job-recommendations'],['ADMIN','admin:admin-dashboard'],['SUPER_ADMIN','admin:admin-dashboard']])('opens the dashboard for %s without another login or onboarding',async(role,target)=>{
  m.session=session(role);render(<ClientLayout/>);
  fireEvent.click(screen.getByRole('link',{name:/Bắt đầu ngay/}));
  expect((await screen.findByTestId('dashboard')).textContent).toBe(target);
  expect(screen.queryByRole('dialog',{name:'Đăng nhập'})).toBeNull();
 });
 it.each([
  ['a returning account',()=>{m.session={...session('FREELANCER'),createdAt:Date.now()-3_600_000,onboardingCompletedAt:Date.now()-3_000_000};}],
  ['a new account that already finished it',()=>{m.session={...session('FREELANCER'),onboardingCompletedAt:Date.now()};}],
 ])('sends %s from ?v=onboarding straight to its workspace',async(_,arrange)=>{
  arrange();window.history.replaceState(null,'','/?v=onboarding');render(<ClientLayout/>);
  expect((await screen.findByTestId('dashboard')).textContent).toBe('freelancer:job-recommendations');
  expect(screen.queryByRole('heading',{name:'Bạn tham gia Prova với tư cách nào?'})).toBeNull();
 });
 it('shows the survey to an older account the server has not seen finish it',async()=>{
  m.session={...fresh('FREELANCER'),createdAt:Date.now()-3_600_000};window.history.replaceState(null,'','/?v=onboarding');render(<ClientLayout/>);
  expect(await screen.findByRole('heading',{name:'Bạn tham gia Prova với tư cách nào?'})).toBeTruthy();
 });
 it('saves the survey on the server before opening the workspace',async()=>{
  m.session=fresh('FREELANCER');window.history.replaceState(null,'','/?v=onboarding');render(<ClientLayout/>);
  await screen.findByRole('heading',{name:'Bạn tham gia Prova với tư cách nào?'});
  for(let i=0;i<4;i++)fireEvent.click(screen.getByRole('button',{name:'Tiếp tục'}));
  let saved!:()=>void;m.complete.mockReturnValue(new Promise<void>(r=>{saved=r;}));
  fireEvent.click(await screen.findByRole('button',{name:/Hoàn tất thiết lập/}));
  expect(m.complete).toHaveBeenCalledWith({role:'freelancer',source:'youtube',domains:['web3_blockchain','ui_ux_design'],primaryGoal:'smart_escrow'});
  await new Promise(r=>setTimeout(r,600));
  expect(screen.queryByTestId('dashboard')).toBeNull();
  // Like the real completeOnboarding: /me now carries the completion time.
  await act(async()=>{m.session=session('FREELANCER');saved();});
  expect((await screen.findByTestId('dashboard')).textContent).toBe('freelancer:job-recommendations');
 });
 it('keeps a brand-new account on ?v=onboarding until it finishes the survey',async()=>{
  m.session=fresh('FREELANCER');window.history.replaceState(null,'','/?v=onboarding');render(<ClientLayout/>);
  expect(await screen.findByRole('heading',{name:'Bạn tham gia Prova với tư cách nào?'})).toBeTruthy();
  expect(screen.queryByTestId('dashboard')).toBeNull();
 });
 it('TestClientLayout_AdminUrl_NonAdmin_FallsBackToTheDashboard',async()=>{
  m.session=session('CLIENT');window.history.replaceState(null,'','/?v=admin&role=admin&tab=admin-users');
  render(<ClientLayout/>);
  expect((await screen.findByTestId('dashboard')).textContent).toMatch(/^client:/);
 });
 it.each(['ADMIN','SUPER_ADMIN'])('TestClientLayout_AdminUrl_%s_OpensProvaAdminOnTheTab',async(role)=>{
  m.session=session(role);window.history.replaceState(null,'','/?v=admin&role=admin&tab=admin-users');
  render(<ClientLayout/>);
  expect((await screen.findByTestId('dashboard')).textContent).toBe('admin:admin-users');
 });
 it.each([['dashboard','FREELANCER'],['admin','ADMIN']])('sends an account that has not finished the survey from ?v=%s to the survey',async(view,role)=>{
  m.session=fresh(role);window.history.replaceState(null,'',`/?v=${view}`);render(<ClientLayout/>);
  expect(await screen.findByRole('heading',{name:'Bạn tham gia Prova với tư cách nào?'})).toBeTruthy();
  expect(screen.queryByTestId('dashboard')).toBeNull();
 });
 it('Get started opens the survey for an account that has not finished it',async()=>{
  m.session=fresh('CLIENT');render(<ClientLayout/>);
  fireEvent.click(screen.getByRole('link',{name:/Bắt đầu ngay/}));
  expect(await screen.findByRole('heading',{name:'Bạn tham gia Prova với tư cách nào?'})).toBeTruthy();
  expect(screen.queryByTestId('dashboard')).toBeNull();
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
