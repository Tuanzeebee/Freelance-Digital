import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LegalPage } from '@/app/components/shared/LegalPage';
import sitemap from '@/app/sitemap';
import { LEGAL_PAGES, legalPage, legalReady } from './legal';

const html = (slug: (typeof LEGAL_PAGES)[number]['slug']) =>
  renderToStaticMarkup(createElement(LegalPage, { slug }));

const owner = () => {
  vi.stubEnv('NEXT_PUBLIC_LEGAL_ENTITY', 'Bên vận hành');
  vi.stubEnv('NEXT_PUBLIC_LEGAL_ADDRESS', 'Địa chỉ');
  vi.stubEnv('NEXT_PUBLIC_PRIVACY_EMAIL', 'lien-he@example.test');
};

// Vitest compiles JSX to the classic runtime here.
vi.stubGlobal('React', React);

afterEach(() => vi.unstubAllEnvs());

describe('legal pages', () => {
  it.each(LEGAL_PAGES.map((p) => p.slug))('%s has one h1 and no way to a purchase', (slug) => {
    const page = html(slug);
    expect(page.match(/<h1/g)).toHaveLength(1);
    expect(page).not.toMatch(/<a\s/);
    expect(page).not.toMatch(/\/pricing|\?v=|Marketplace|thanh toán ngay|Mua ngay/i);
  });

  it('is not ready while any operator detail is missing', () => {
    expect(legalReady()).toBe(false);
    owner();
    expect(legalReady()).toBe(true);
    vi.stubEnv('NEXT_PUBLIC_PRIVACY_EMAIL', ' ');
    expect(legalReady()).toBe(false);
  });

  it('shows the operator only when every detail is set', () => {
    expect(html('privacy')).toContain('đang được cập nhật');
    owner();
    const page = html('privacy');
    expect(page).toContain('Bên vận hành');
    expect(page).toContain('lien-he@example.test');
    expect(page).not.toContain('đang được cập nhật');
  });

  it('names what the privacy policy must cover', () => {
    const text = JSON.stringify(legalPage('privacy'));
    for (const word of ['KYC', 'Tin nhắn', 'Privy', 'Firebase', 'OpenAI', 'SePay', 'blockchain', '30 ngày']) {
      expect(text).toContain(word);
    }
  });

  it('explains deletion with the app name, steps and the 30 days', () => {
    const text = JSON.stringify(legalPage('delete-account'));
    for (const word of ['Prova', 'Cài đặt', 'website', 'Dữ liệu bị xoá', 'Dữ liệu được giữ lại', '30 ngày']) {
      expect(text).toContain(word);
    }
  });

  it('lists every page in the sitemap', () => {
    const urls = sitemap().map((entry) => entry.url);
    for (const { slug } of LEGAL_PAGES) {
      expect(urls.some((url) => url.endsWith(`/${slug}`))).toBe(true);
    }
  });
});
