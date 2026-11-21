import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Session } from '../../../lib/session';
import ClientLayout from './ClientLayout';
import { requestOpen } from '../../../lib/nav';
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
vi.mock('./Header',()=>({default:(p:{onAuthClick?: (mode:'login')=>void;onLogout?:()=>void})=><><button onClick={()=>p.onAuthClick?.('login')}>Open test sign-in</button><button onClick={p.onLogout}>Test sign out</button></>}));
vi.mock('../workspace/DashboardHeader',()=>({default:()=>null}));
// Privy + wagmi load lazily (ADR-056); here a pass-through, so no SDK is pulled into jsdom.
vi.mock('../auth/WalletProviders',()=>({default:(p:{children:React.ReactNode})=><div data-testid="wallet-providers">{p.children}</div>,PrivyLoginGate:(p:{children:React.ReactNode})=><>{p.children}</>}));
vi.mock('../auth/AuthView',()=>({default:(p:{onBack:()=>void;onAuthSuccess:(data:unknown)=>void})=> <div role="dialog" aria-label="Đăng nhập"><button onClick={p.onBack}>Cancel test sign-in</button><button onClick={()=>p.onAuthSuccess({email:'',fullName:'Real User',role:'client'})}>Complete test sign-in</button></div>,toAuthUserData:vi.fn()}));
vi.mock('../workspace/DashboardView',()=>({default:(p:{initialUserRole:string;initialActiveSidebar:string})=><div data-testid="dashboard">{p.initialUserRole}:{p.initialActiveSidebar}</div>}));
vi.mock('../admin/AdminWorkspaceView',()=>({default:(p:{initialTab?:string})=><div data-testid="dashboard">admin:{p.initialTab}</div>}));
vi.mock('../landing/StatTicker',()=>({default:()=>null}));
vi.mock('../landing/PartnersSection',()=>({default:()=> <section data-testid="technology">Công nghệ nền tảng</section>}));
vi.mock('../landing/HowItWorksSection',()=>({default:()=>null}));
vi.mock('../landing/ShowcaseSection',()=>({default:()=>null}));
vi.mock('../landing/TrustSection',()=>({default:()=>null}));
vi.mock('../landing/Footer',()=>({default:()=>null}));
vi.mock('../landing/HeroGallery',()=>({default:()=>null}));
vi.mock('../workspace/ProfileBasicsDialog',()=>({default:(p:{mode:string;fields:{skills:boolean};onClose:()=>void;onDone?:()=>void})=><div role="dialog" aria-label="Hồ sơ cơ bản" data-mode={p.mode} data-skills={String(p.fields.skills)}><button onClick={p.onClose}>Để sau</button><button onClick={p.onDone}>Lưu hồ sơ</button></div>}));

// A returning account by default; fresh() is one the server has not seen finish the survey.
const session=(role:string):Session=>({accountId:'self',email:'',displayName:'Real User',roles:[role],wallets:[],createdAt:Date.now(),onboardingCompletedAt:Date.now()});
const fresh=(role:string):Session=>({...session(role),onboardingCompletedAt:undefined});
// Pending workspace intents from older links/OAuth returns remain supported
// after the redundant landing CTA is removed.
const resumeWorkspaceEntry=()=>{
 window.history.replaceState(null,'','/?v=dashboard');
 sessionStorage.setItem('prova_landing_action','get-started');
 return render(<ClientLayout/>);
};
beforeEach(()=>{
 m.session=null;m.restore.mockReset().mockImplementation(async()=>m.session);m.complete.mockReset();
 window.history.replaceState(null,'','/');localStorage.clear();sessionStorage.clear();vi.spyOn(window,'scrollTo').mockImplementation(()=>{});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();localStorage.clear();sessionStorage.clear();window.history.replaceState(null,'','/');});
describe('homepage workspace journeys',()=>{
 it('places platform technologies immediately after the hero',()=>{
  const view=render(<ClientLayout/>);
  expect(view.container.querySelector('#aimatching')?.nextElementSibling).toBe(screen.getByTestId('technology'));
 });
 it.each([
  [/Studio \/ Doanh nghiệp Web3/, 'CLIENT', 'client:manage-jobs'],
  [/Creator \/ Tác giả tài sản số/, 'FREELANCER', 'freelancer:asset-hub'],
 ] as const)('keeps the original persona destination after a resumed workspace entry and onboarding (%s)',async(label,role,target)=>{
  m.session=fresh(role);resumeWorkspaceEntry();
  await screen.findByRole('heading',{name:'Bạn tham gia Prova với tư cách nào?'},{timeout:3000});
  fireEvent.click(screen.getByRole('button',{name:label}));
  for(let i=0;i<4;i++)fireEvent.click(screen.getByRole('button',{name:'Tiếp tục'}));
  m.complete.mockImplementation(async()=>{m.session=session(role);});
  fireEvent.click(await screen.findByRole('button',{name:/Hoàn tất thiết lập/}));
  expect((await screen.findByTestId('dashboard')).textContent).toBe(target);
 },15_000); // the whole onboarding flow renders: ~2.6 s alone, past 5 s under a parallel run
 it('forgets an abandoned Marketplace intent when signing out during onboarding',async()=>{
  m.session=fresh('FREELANCER');render(<ClientLayout/>);
  fireEvent.click(screen.getAllByRole('link',{name:'Khám phá Marketplace'})[0]);
  await screen.findByRole('heading',{name:'Bạn tham gia Prova với tư cách nào?'});
  fireEvent.click(screen.getByRole('button',{name:'Test sign out'}));
  expect(sessionStorage.getItem('prova_landing_action')).toBeNull();
 });
 it('preserves Marketplace through mandatory first-time onboarding',async()=>{
  m.session=fresh('FREELANCER');render(<ClientLayout/>);
  fireEvent.click(screen.getAllByRole('link',{name:'Khám phá Marketplace'})[0]);
  await screen.findByRole('heading',{name:'Bạn tham gia Prova với tư cách nào?'});
  for(let i=0;i<4;i++)fireEvent.click(screen.getByRole('button',{name:'Tiếp tục'}));
  m.complete.mockImplementation(async()=>{m.session=session('FREELANCER');});
  fireEvent.click(await screen.findByRole('button',{name:/Hoàn tất thiết lập/}));
  expect((await screen.findByTestId('dashboard')).textContent).toBe('freelancer:asset-marketplace');
  expect(sessionStorage.getItem('prova_landing_action')).toBeNull();
 });
 it.each([
  [/Freelancer \/ Chuyên gia độc lập/,'FREELANCER','true'],
  [/Khách hàng \/ Nhà tuyển dụng/,'CLIENT','false'],
 ] as const)('TestClientLayout_AfterOnboarding_AsksForTheBasicProfile (%s)',async(label,role,skills)=>{
  m.session=fresh(role);resumeWorkspaceEntry();
  await screen.findByRole('heading',{name:'Bạn tham gia Prova với tư cách nào?'},{timeout:3000});
  fireEvent.click(screen.getByRole('button',{name:label}));
  for(let i=0;i<4;i++)fireEvent.click(screen.getByRole('button',{name:'Tiếp tục'}));
  m.complete.mockImplementation(async()=>{m.session=session(role);});
  fireEvent.click(await screen.findByRole('button',{name:/Hoàn tất thiết lập/}));
  await screen.findByTestId('dashboard');
  const basics=await screen.findByRole('dialog',{name:'Hồ sơ cơ bản'});
  expect(basics.dataset.mode).toBe('onboarding');
  expect(basics.dataset.skills).toBe(skills);
  fireEvent.click(screen.getByRole('button',{name:'Để sau'}));
  expect(screen.queryByRole('dialog',{name:'Hồ sơ cơ bản'})).toBeNull();
 });
 it('TestClientLayout_ReturningAccount_NoBasicProfileModal',async()=>{
  m.session=session('FREELANCER');window.history.replaceState(null,'','/?v=dashboard&role=freelancer&tab=job-recommendations');
  render(<ClientLayout/>);
  await screen.findByTestId('dashboard');
  expect(screen.queryByRole('dialog',{name:'Hồ sơ cơ bản'})).toBeNull();
 });
 it('restores the requested Marketplace destination after a full-page OAuth return',async()=>{
  const first=render(<ClientLayout/>);
  fireEvent.click(screen.getAllByRole('link',{name:'Khám phá Marketplace'})[0]);
  await screen.findByRole('dialog',{name:'Đăng nhập'});
  first.unmount();
  m.session=session('CLIENT');window.history.replaceState(null,'','/?oauth=ok');
  render(<ClientLayout/>);
  expect((await screen.findByTestId('dashboard')).textContent).toBe('client:asset-marketplace');
 });
 it('forgets a cancelled Marketplace destination before a later independent sign-in',async()=>{
  render(<ClientLayout/>);
  fireEvent.click(screen.getAllByRole('link',{name:'Khám phá Marketplace'})[0]);
  await screen.findByRole('dialog',{name:'Đăng nhập'});
  fireEvent.click(screen.getByRole('button',{name:'Cancel test sign-in'}));
  fireEvent.click(screen.getByRole('button',{name:'Open test sign-in'}));
  m.session=session('CLIENT');
  fireEvent.click(screen.getByRole('button',{name:'Complete test sign-in'}));
  expect((await screen.findByTestId('dashboard')).textContent).toBe('client:spending');
 });
 it('opens Marketplace in the authenticated account role',async()=>{
  m.session=session('FREELANCER');render(<ClientLayout/>);
  fireEvent.click(screen.getAllByRole('link',{name:'Khám phá Marketplace'})[0]);
  expect((await screen.findByTestId('dashboard')).textContent).toBe('freelancer:asset-marketplace');
 });
 it('opens the existing post-job screen for a client',async()=>{
  m.session=session('CLIENT');render(<ClientLayout/>);
  fireEvent.click(screen.getAllByRole('link',{name:'Đăng dự án'})[0]);
  expect((await screen.findByTestId('dashboard')).textContent).toBe('client:post-job');
 });
 it('never grants a client-only account a freelancer role from a sell link',async()=>{
  m.session=session('CLIENT');render(<ClientLayout/>);
  fireEvent.click(screen.getByRole('link',{name:'Bắt đầu bán'}));
  expect((await screen.findByTestId('dashboard')).textContent).toBe('client:profile');
 });
 it('keeps the requested Marketplace destination through sign-in',async()=>{
  m.session=null;render(<ClientLayout/>);
  fireEvent.click(screen.getAllByRole('link',{name:'Khám phá Marketplace'})[0]);
  expect(await screen.findByRole('dialog',{name:'Đăng nhập'})).toBeTruthy();
  // The real auth callback supplies the session through AuthView.
  m.session=session('CLIENT');
  fireEvent.click(screen.getByRole('button',{name:'Complete test sign-in'}));
  expect((await screen.findByTestId('dashboard')).textContent).toBe('client:asset-marketplace');
 });
 it('keeps the background shell on the hydration-safe application root',()=>{
  const {container}=render(<ClientLayout/>);
  const root=container.querySelector('#prova-root');
  expect(root?.tagName).toBe('SECTION');
  expect(root?.classList.contains(workspaceBackground.shell)).toBe(true);
 });
 it('TestClientLayout_Landing_LoadsWalletProvidersOnlyWhenSignInOpens',async()=>{
  render(<ClientLayout/>);
  await waitFor(()=>expect(m.restore).toHaveBeenCalled());
  await new Promise((r)=>setTimeout(r,50));
  expect(screen.queryByTestId('wallet-providers')).toBeNull(); // a visitor never downloads Privy/wagmi (ADR-056)
  fireEvent.click(screen.getByText('Open test sign-in'));
  expect(await screen.findByTestId('wallet-providers')).toBeTruthy();
  expect(await screen.findByRole('dialog',{name:'Đăng nhập'})).toBeTruthy();
 });
 it('TestClientLayout_SignInButtonHover_PreloadsWalletProviders',async()=>{
  render(<ClientLayout/>);
  await waitFor(()=>expect(m.restore).toHaveBeenCalled());
  const button=document.createElement('button');button.setAttribute('data-auth-intent','');document.body.appendChild(button);
  expect(screen.queryByTestId('wallet-providers')).toBeNull();
  fireEvent.pointerOver(button); // Privy, and so its captcha, starts before the click
  expect(await screen.findByTestId('wallet-providers')).toBeTruthy();
  expect(screen.queryByRole('dialog',{name:'Đăng nhập'})).toBeNull();
  button.remove();
 });
 it('TestClientLayout_WorkspaceUrl_LoadsWalletProvidersAtBoot',async()=>{
  m.session=session('CLIENT');resumeWorkspaceEntry();
  expect(await screen.findByTestId('wallet-providers')).toBeTruthy();
  expect(await screen.findByTestId('dashboard')).toBeTruthy();
 });
 it('opens the existing login popup when signed out',async()=>{
  resumeWorkspaceEntry();
  expect(await screen.findByRole('dialog',{name:'Đăng nhập'})).toBeTruthy();
  expect(screen.queryByTestId('dashboard')).toBeNull();
 });
 it('does not trust a stale display profile as an authenticated session',async()=>{
  localStorage.setItem('prova_auth_user',JSON.stringify({fullName:'Old Account',role:'freelancer'}));
  resumeWorkspaceEntry();
  expect(await screen.findByRole('dialog',{name:'Đăng nhập'})).toBeTruthy();
  expect(screen.queryByTestId('dashboard')).toBeNull();
 });
 it.each([['CLIENT','client:spending'],['FREELANCER','freelancer:job-recommendations'],['ADMIN','admin:admin-dashboard'],['SUPER_ADMIN','admin:admin-dashboard']])('opens the dashboard for %s without another login or onboarding',async(role,target)=>{
  m.session=session(role);resumeWorkspaceEntry();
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
 it('TestClientLayout_RoleSwitchFromTheMenu_UpdatesTheWorkspaceRole',async()=>{
  m.session=session('BOTH');window.history.replaceState(null,'','/?v=dashboard&role=client&tab=spending');
  render(<ClientLayout/>);
  expect((await screen.findByTestId('dashboard')).textContent).toBe('client:spending');
  act(()=>requestOpen({role:'freelancer',tab:'job-recommendations'}));
  expect(screen.getByTestId('dashboard').textContent).toMatch(/^freelancer:/);
 });
 it('TestClientLayout_RoleRequestTheAccountLacks_IsIgnored',async()=>{
  m.session=session('CLIENT');window.history.replaceState(null,'','/?v=dashboard&role=client&tab=spending');
  render(<ClientLayout/>);
  expect((await screen.findByTestId('dashboard')).textContent).toBe('client:spending');
  act(()=>requestOpen({role:'freelancer',tab:'my-proposals'}));
  expect(screen.getByTestId('dashboard').textContent).toMatch(/^client:/);
 });
 it('TestClientLayout_BrowserBack_ReopensThePreviousScreen',async()=>{
  m.session=session('CLIENT');window.history.replaceState(null,'','/?v=dashboard&role=client&tab=spending');
  render(<ClientLayout/>);
  expect((await screen.findByTestId('dashboard')).textContent).toBe('client:spending');
  // the browser moved to an earlier entry: the workspace reopens the tab it names
  await act(async()=>{window.history.replaceState(null,'','/?v=dashboard&role=client&tab=manage-jobs');window.dispatchEvent(new PopStateEvent('popstate'));});
  expect(screen.getByTestId('dashboard').textContent).toBe('client:manage-jobs');
  // back to the landing entry: the landing page, not the workspace
  await act(async()=>{window.history.replaceState(null,'','/');window.dispatchEvent(new PopStateEvent('popstate'));});
  expect(screen.queryByTestId('dashboard')).toBeNull();
 });
 it('TestClientLayout_BrowserBack_SignedOut_StaysOffTheWorkspace',async()=>{
  render(<ClientLayout/>);
  await act(async()=>{});
  await act(async()=>{window.history.replaceState(null,'','/?v=dashboard&role=client&tab=wallet');window.dispatchEvent(new PopStateEvent('popstate'));});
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
 it('a resumed workspace entry opens the survey for an account that has not finished it',async()=>{
  m.session=fresh('CLIENT');resumeWorkspaceEntry();
  expect(await screen.findByRole('heading',{name:'Bạn tham gia Prova với tư cách nào?'})).toBeTruthy();
  expect(screen.queryByTestId('dashboard')).toBeNull();
 });
 it('waits for session restoration before deciding whether to ask for login',async()=>{
  let complete!:(value:Session|null)=>void;
  m.restore.mockReturnValue(new Promise<Session|null>(resolve=>{complete=resolve;}));
  resumeWorkspaceEntry();
  expect(screen.queryByRole('dialog',{name:'Đăng nhập'})).toBeNull();
  await act(async()=>{m.session=session('CLIENT');complete(m.session);});
  expect((await screen.findByTestId('dashboard')).textContent).toBe('client:spending');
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
