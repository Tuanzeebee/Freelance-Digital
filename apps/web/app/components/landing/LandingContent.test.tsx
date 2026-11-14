import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import LandingContent from './LandingContent';

afterEach(cleanup);

describe('LandingContent', () => {
  it('explains the three audiences and all five product values', () => {
    render(<LandingContent lang="VN" onAction={vi.fn()} />);

    for (const name of ['Freelancers', 'Khách hàng', 'Doanh nghiệp & studio']) {
      expect(screen.getByRole('heading', { name })).toBeTruthy();
    }
    for (const name of [
      'Digital Asset Marketplace',
      'AI-powered Freelancer Matching',
      'NFT Ownership & Verification',
      'Smart Contract & Transaction Transparency',
      'Secure Digital Asset Delivery',
    ]) {
      expect(screen.getByRole('heading', { name })).toBeTruthy();
    }
    expect(screen.getByRole('heading', { name: 'Từ tìm người đến bàn giao tài sản' })).toBeTruthy();
    expect(document.getElementById('solutions')).toBeTruthy();
    expect(document.getElementById('products')).toBeTruthy();
    expect(document.getElementById('escrow')).toBeTruthy();
  });

  it('shows all five assets with the approved real cover pairings', () => {
    render(<LandingContent lang="VN" onAction={vi.fn()} />);
    const marketplace = screen.getByTestId('marketplace-preview');
    for (const title of ['Web3 Dashboard UI', 'Blue Motion Study', 'Smart Contract Kit', 'Glass Geometry', 'Orbit Sound Pack']) {
      expect(within(marketplace).getByText(title)).toBeTruthy();
    }
    const web3 = within(marketplace).getByText('Web3 Dashboard UI').closest('li');
    const motion = within(marketplace).getByText('Blue Motion Study').closest('li');
    expect(web3?.querySelector('img')?.getAttribute('src')).toContain('blue-ribbon.webp');
    expect(motion?.querySelector('img')?.getAttribute('src')).toContain('crystal-peak.webp');
    for (const type of ['FIG', 'PNG', 'SOL', 'GLB', 'WAV']) {
      expect(within(marketplace).getByText(type)).toBeTruthy();
    }
  });

  it('dispatches the remaining journey actions without redundant closing controls', () => {
    const onAction = vi.fn();
    render(<LandingContent lang="VN" onAction={onAction} />);
    const audience = screen.getByRole('region', { name: 'Prova dành cho bạn' });
    fireEvent.click(within(audience).getByRole('link', { name: 'Bắt đầu bán' }));
    expect(onAction).toHaveBeenLastCalledWith('sell');
    fireEvent.click(within(audience).getByRole('link', { name: 'Khám phá Marketplace' }));
    expect(onAction).toHaveBeenLastCalledWith('marketplace');
    fireEvent.click(within(audience).getByRole('link', { name: 'Đăng dự án' }));
    expect(onAction).toHaveBeenLastCalledWith('post-project');

    const closing = screen.getByRole('region', { name: 'Bắt đầu theo nhu cầu của bạn' });
    fireEvent.click(within(closing).getByRole('link', { name: 'Tìm freelancer' }));
    expect(onAction).toHaveBeenLastCalledWith('matching');
    expect(within(closing).queryByRole('link', { name: 'Bắt đầu ngay' })).toBeNull();
    expect(within(closing).queryByRole('link', { name: 'Kết nối ví · Demo Fuji' })).toBeNull();

    for (const fragment of document.querySelectorAll('[data-illustration]')) {
      expect(fragment.querySelector('button, a, input, select, textarea')).toBeNull();
    }
  });

  it('retains real destinations and leaves modified clicks to the browser', () => {
    const onAction = vi.fn();
    render(<LandingContent lang="VN" onAction={onAction} />);
    const audience = screen.getByRole('region', { name: 'Prova dành cho bạn' });
    const sell = within(audience).getByRole('link', { name: 'Bắt đầu bán' });
    expect(sell.getAttribute('href')).toBe('/?v=dashboard&role=freelancer&tab=asset-upload');
    const closing = screen.getByRole('region', { name: 'Bắt đầu theo nhu cầu của bạn' });
    const matching = within(closing).getByRole('link', { name: 'Tìm freelancer' });
    expect(matching.getAttribute('href')).toBe('/?v=aimatching');
    // Suppress jsdom's navigation while checking that React does not intercept it.
    matching.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(matching, { ctrlKey: true });
    fireEvent.click(matching, { metaKey: true });
    fireEvent.click(matching, { shiftKey: true });
    fireEvent.click(matching, { altKey: true });
    expect(onAction).not.toHaveBeenCalled();
  });

  it('keeps payment and ownership claims truthful and the four steps in order', () => {
    render(<LandingContent lang="VN" onAction={vi.fn()} />);
    expect(screen.getAllByText('VietQR · Test').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Ví crypto · Demo Fuji').length).toBeGreaterThan(0);
    expect(screen.getByText('AssetRegistry · Fuji testnet')).toBeTruthy();
    expect(screen.getByText('Chờ nghiệm thu')).toBeTruthy();
    expect(screen.queryByText('Ví crypto là tùy chọn demo trên Avalanche Fuji.')).toBeNull();
    expect(screen.queryByText(/Verified|0x[a-f0-9]{8}|\d+%/i)).toBeNull();
    const steps = screen.getByRole('list', { name: 'Quy trình giao dịch' });
    expect(within(steps).getAllByRole('heading').map((node) => node.textContent)).toEqual([
      'Đăng tài sản số', 'AI Matching', 'Ký quỹ đến khi nghiệm thu', 'Bằng chứng sở hữu on-chain',
    ]);
  });

  it('provides the full English journey and English illustration copy', () => {
    render(<LandingContent lang="EN" onAction={vi.fn()} />);
    for (const name of ['Prova is for you', 'Clients', 'Businesses & studios', 'From finding talent to asset delivery', 'Digital asset transactions in 4 steps', 'Start with what you need']) {
      expect(screen.getByRole('heading', { name })).toBeTruthy();
    }
    expect(screen.queryByRole('link', { name: 'Get started' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Connect wallet · Fuji demo' })).toBeNull();
    expect(screen.queryByText('Crypto wallets are an optional demo on Avalanche Fuji.')).toBeNull();
    expect(screen.getByText('Awaiting acceptance')).toBeTruthy();
    expect(screen.getAllByText('Required skills').length).toBeGreaterThan(0);
    expect(screen.queryByText('Kỹ năng cần thiết')).toBeNull();
    expect(screen.queryByText('Chờ nghiệm thu')).toBeNull();
  });
});
