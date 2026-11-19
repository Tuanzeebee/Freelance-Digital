import React from 'react';
import { renderToString } from 'react-dom/server';
import { hydrateRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import Header from './Header';

const m=vi.hoisted(()=>({avatar:'https://example.com/avatar.jpg' as string|undefined}));
vi.mock('../../../lib/billing', async (orig) => ({ ...(await orig<typeof import('../../../lib/billing')>()), useBillingMe: () => ({ data: undefined }) }));
vi.mock('../../../lib/session',async orig=>({...await orig<typeof import('../../../lib/session')>(),useSession:()=>({accountId:'self',displayName:'Real User',email:'',wallets:[],roles:['FREELANCER'],avatarUrl:m.avatar})}));
vi.mock('../../../lib/profile',async original=>({...await original<typeof import('../../../lib/profile')>(),useMyProfile:()=>({data:{kyc_status:'none'}})}));
const props={
 lang:'EN' as const,theme:'light' as const,setLang:vi.fn(),setTheme:vi.fn(),
 isLangMenuOpen:false,setIsLangMenuOpen:vi.fn(),isMobileMenuOpen:false,setIsMobileMenuOpen:vi.fn(),
 currentUser:{fullName:'Real User',email:''},
};
afterEach(()=>{cleanup();localStorage.clear();m.avatar='https://example.com/avatar.jpg';});
describe('homepage header avatar',()=>{
 it('hydrates the server header and page content with a restored account',async()=>{
  const openDashboard=vi.fn();
  const view=<div><Header {...props} onDashboardClick={openDashboard}/><main>Server page content</main></div>;
  const errors=vi.spyOn(console,'error').mockImplementation(()=>{});
  const container=document.createElement('div');container.innerHTML=renderToString(view);document.body.appendChild(container);
  errors.mockClear(); // Motion's layout effects warn during jsdom SSR, before hydration.
  const serverMain=container.querySelector('main');
  const serverHeader=container.querySelector('header');expect(serverHeader).toBeTruthy();
  expect(container.querySelector('img[alt="Your profile photo"]')).toBeNull();
  localStorage.setItem('prova_auth_user',JSON.stringify({fullName:'Real User',email:'',role:'freelancer'}));
  const recoverable=vi.fn();let root:Root|undefined;
  try{
   await act(async()=>{root=hydrateRoot(container,view,{onRecoverableError:recoverable});});
   expect(recoverable).not.toHaveBeenCalled();expect(errors).not.toHaveBeenCalled();
   expect(container.querySelector('main')).toBe(serverMain);
   expect(container.querySelector('header')).toBe(serverHeader);
   expect(container.querySelector('img[alt="Your profile photo"]')?.getAttribute('src')).toBe(m.avatar);
   fireEvent.click(screen.getByText('Real User'));
   expect(screen.getByRole('link',{name:'My Profile'}).getAttribute('href')).toBe('/?v=dashboard&role=freelancer&tab=profile');
   expect(openDashboard).not.toHaveBeenCalled();
  }finally{await act(async()=>root?.unmount());container.remove();errors.mockRestore();}
 });
 it.each([false,true])('uses the real photo with the mobile menu open=%s',mobile=>{
  const {rerender}=render(<Header {...props} isMobileMenuOpen={mobile}/>);
  expect(screen.getAllByRole('link',{name:'Dashboard'}).length).toBe(mobile?2:1);
  expect(screen.queryByRole('button',{name:/^(Dashboard|Open Dashboard)$/})).toBeNull();
  const photos=screen.getAllByRole('img',{name:'Your profile photo'});
  expect(photos.length).toBe(1);
  for(const photo of photos) expect(photo.getAttribute('src')).toBe(m.avatar);
  m.avatar='https://example.com/updated.jpg';rerender(<Header {...props} isMobileMenuOpen={mobile}/>);
  for(const photo of screen.getAllByRole('img',{name:'Your profile photo'})) expect(photo.getAttribute('src')).toBe(m.avatar);
 });
 it.each(['landing','aimatching','products'] as const)('opens the dashboard from the %s navbar',currentView=>{
  const openDashboard=vi.fn();
  render(<Header {...props} currentView={currentView} onDashboardClick={openDashboard}/>);
  fireEvent.click(screen.getByRole('link',{name:'Dashboard'}));
  expect(openDashboard).toHaveBeenCalledOnce();
 });
 it('hides the dashboard on the landing page when signed out',()=>{
  render(<Header {...props} currentUser={null} currentView="landing"/>);
  expect(screen.queryByRole('link',{name:'Dashboard'})).toBeNull();
 });
 it('keeps the account menu usable if the avatar is missing or fails',()=>{
  const {rerender}=render(<Header {...props}/>);
  fireEvent.error(screen.getByRole('img',{name:'Your profile photo'}));
  expect(screen.queryByRole('img',{name:'Your profile photo'})).toBeNull();
  expect(screen.getByText('RU')).toBeTruthy();
  m.avatar=undefined;rerender(<Header {...props}/>);
  expect(screen.getByText('Real User')).toBeTruthy();
 });
 it('puts account links and logout inside the shared dashboard dropdown',()=>{
  const logout=vi.fn();render(<Header {...props} onLogout={logout}/>);
  expect(screen.queryByTitle('Logout session')).toBeNull();
  expect(screen.queryByText('Sign Out Securely')).toBeNull();
  fireEvent.click(screen.getByText('Real User'));
  for(const [name,tab] of [['My Profile','profile'],['Account Settings','settings']]){
   expect(screen.getByRole('link',{name}).getAttribute('href')).toBe('/?v=dashboard&role=freelancer&tab='+tab);
  }
  // ADR-054: only sandbox accounts have a wallet screen
  expect(screen.queryByRole('link',{name:'Wallet & Earnings'})).toBeNull();
  expect(screen.queryByText('KYC Verified')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Sign Out Securely'}));expect(logout).toHaveBeenCalledOnce();
 });
});
