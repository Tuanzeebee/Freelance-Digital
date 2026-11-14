import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import DashboardHeader from './DashboardHeader';
import { useOpenRequests } from '../../../lib/nav';
vi.mock('../notifications/NotificationBell',()=>({default:()=>null}));
vi.mock('../marketplace/CartDropdown',()=>({default:()=>null}));
const m=vi.hoisted(()=>({avatar:'https://example.com/avatar.jpg'}));
vi.mock('../../../lib/billing', async (orig) => ({ ...(await orig<typeof import('../../../lib/billing')>()), useBillingMe: () => ({ data: undefined }) }));
vi.mock('../../../lib/session',async orig=>({...await orig<typeof import('../../../lib/session')>(),useSession:()=>({accountId:'self',displayName:'Real User',email:'',wallets:['0x123'],avatarUrl:m.avatar})}));
vi.mock('../../../lib/profile',()=>({initialsOf:()=> 'RU',useMyProfile:()=>({data:{kyc_status:'none'}})}));
afterEach(cleanup);
describe('account menu links',()=>{
 it('shows the current profile photo and updates when the saved avatar changes',()=>{
  const props={lang:'EN' as const,theme:'light' as const,onHomeClick:vi.fn(),onLogout:vi.fn()};
  const {rerender}=render(<DashboardHeader {...props}/>);
  expect(screen.queryByTitle('Back to Home')).toBeNull();
  expect(screen.getByRole('img',{name:'Your profile photo'}).getAttribute('src')).toBe(m.avatar);
  expect(screen.queryByText('RU')).toBeNull();
  m.avatar='https://example.com/new-avatar.jpg';rerender(<DashboardHeader {...props}/>);
  expect(screen.getByRole('img',{name:'Your profile photo'}).getAttribute('src')).toBe(m.avatar);
  fireEvent.error(screen.getByRole('img',{name:'Your profile photo'}));expect(screen.getByText('RU')).toBeTruthy();
 });
 it.each([['My Profile','profile'],['Wallet & Earnings','wallet'],['Account Settings','settings']])('opens %s through the dashboard event when no setter was passed', (name,tab)=>{
  const opened=vi.fn();function Page(){useOpenRequests(opened);return <DashboardHeader lang="EN" theme="light" userRole="freelancer" onHomeClick={vi.fn()} onLogout={vi.fn()}/>;}
  render(<Page/>);fireEvent.click(screen.getByText('Real User'));
  const link=screen.getByRole('link',{name});expect(link.getAttribute('href')).toBe('/?v=dashboard&role=freelancer&tab='+tab);
  fireEvent.click(link);expect(opened).toHaveBeenCalledWith({tab});
  expect(screen.queryByText('KYC Verified')).toBeNull();expect(screen.queryByText('2.500 USDC')).toBeNull();
 });
});
