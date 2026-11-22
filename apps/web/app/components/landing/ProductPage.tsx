"use client";
// Public products page (?v=products): guests browse the real marketplace and the open jobs; buying,
// adding to the cart or applying asks them to sign in over this same page. The open asset, job or
// search lives in the URL (lib/nav), so a reload, Back, or the remount when Privy/wagmi arrive
// (ADR-056 D3) lands on the same screen.
import React, { useEffect, useState } from 'react';
import { BriefcaseBusiness, LayoutGrid, LogIn } from 'lucide-react';

import { readNav, writeNav } from '@/lib/nav';
import { requestSignIn } from '@/lib/signIn';
import { useSession } from '@/lib/session';
import AssetMarketplaceView from '../marketplace/AssetMarketplaceView';
import AssetDetailsView from '../marketplace/AssetDetailsView';
import AssetSearchView from '../marketplace/AssetSearchView';
import FreelancerJobListView from '../freelancer/FreelancerJobListView';
import { BackLink, Shimmer } from '../marketplace/ui';
import PublicJobDetail from './PublicJobDetail';
import type { LandingAction } from './landing-types';

interface ProductPageProps {
  lang: 'VN' | 'EN';
  theme: 'light' | 'dark';
  onBack: () => void;
  /** Workspace destinations (sell an asset): sign-in first when needed, then the right tab. */
  onAction: (action: LandingAction) => void;
  /** The asset page reads the chain through wagmi, which the landing loads only on demand. */
  walletReady: boolean;
  onNeedWallet: () => void;
}

type Tab = 'assets' | 'jobs';
interface Screen { tab: Tab; asset: string; job: string; q: string | null }

function readScreen(): Screen {
  const n = readNav();
  return { tab: n.tab === 'jobs' ? 'jobs' : 'assets', asset: n.asset ?? '', job: n.job ?? '', q: n.q ?? null };
}

export default function ProductPage({ lang, theme, onBack, onAction, walletReady, onNeedWallet }: ProductPageProps) {
  const vn = lang === 'VN';
  const signedIn = !!useSession();
  // After hydration: the static first render must match the server.
  const [screen, setScreen] = useState<Screen | null>(null);
  useEffect(() => {
    const sync = () => setScreen(readScreen());
    sync();
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  const needWallet = !!screen?.asset && !walletReady;
  useEffect(() => {
    if (needWallet) onNeedWallet();
  }, [needWallet, onNeedWallet]);

  const go = (next: Partial<Screen>) => {
    const s = { ...(screen ?? readScreen()), asset: '', job: '', q: null, ...next };
    writeNav({ tab: s.tab, asset: s.asset, job: s.job, q: s.q ?? '' });
    setScreen(s);
    window.scrollTo({ top: 0 });
  };
  const backToList = () => go({});

  const body = () => {
    if (!screen) return <Shimmer className="h-96" />;
    if (screen.asset) {
      return walletReady
        ? <AssetDetailsView lang={lang} theme={theme} assetId={screen.asset} onBack={backToList} onOpenAsset={(id) => go({ asset: id })} />
        : <Shimmer className="h-96" />;
    }
    if (screen.job) return <PublicJobDetail lang={lang} jobId={screen.job} onBack={backToList} />;
    if (screen.tab === 'jobs') return <FreelancerJobListView lang={lang} theme={theme} onSelectJob={(v) => go({ tab: 'jobs', job: v.job.id })} />;
    if (screen.q !== null) {
      return (
        <div className="space-y-4">
          <BackLink onClick={backToList}>Marketplace</BackLink>
          <AssetSearchView lang={lang} theme={theme} initialQuery={screen.q}
            onQueryChange={(q) => writeNav({ q }, { replace: true })}
            onSelectAsset={(id) => go({ asset: id })} />
        </div>
      );
    }
    return (
      <AssetMarketplaceView lang={lang} theme={theme}
        onSelectAsset={(id) => go({ asset: id })}
        onNavigateToSearch={(q) => go({ q })}
        onNavigateToUpload={() => onAction('sell')} />
    );
  };

  const tabs: { id: Tab; label: string; icon: typeof LayoutGrid }[] = [
    { id: 'assets', label: vn ? 'Tài sản số' : 'Digital assets', icon: LayoutGrid },
    { id: 'jobs', label: vn ? 'Job đang tuyển' : 'Open jobs', icon: BriefcaseBusiness },
  ];
  const active = screen?.tab ?? 'assets';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <nav aria-label={vn ? 'Đường dẫn' : 'Breadcrumb'} className="text-[13px] text-text-muted">
          <button type="button" onClick={onBack} className="hover:text-brand-cobalt transition-colors cursor-pointer">{vn ? 'Trang chủ' : 'Home'}</button>
          <span aria-hidden="true" className="mx-2">/</span>
          <span className="text-text-primary font-semibold">{vn ? 'Sản phẩm' : 'Products'}</span>
        </nav>
        <div role="group" aria-label={vn ? 'Loại sản phẩm' : 'Product type'} className="inline-flex p-1 rounded-xl bg-bg-secondary border border-border-primary">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-pressed={active === id}
              onClick={() => go({ tab: id })}
              className={`inline-flex items-center gap-2 h-9 px-4 rounded-lg text-[13px] font-semibold transition-colors cursor-pointer ${active === id ? 'bg-bg-card text-brand-cobalt shadow-sm' : 'text-text-muted hover:text-text-primary'}`}>
              <Icon className="w-4 h-4" strokeWidth={2} aria-hidden="true" />{label}
            </button>
          ))}
        </div>
      </div>

      {!signedIn && (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6 px-4 py-3 rounded-2xl border border-border-primary bg-bg-card">
          <p className="text-[13px] text-text-muted">
            {vn
              ? 'Bạn đang xem với tư cách khách. Đăng nhập khi muốn mua tài sản, thêm vào giỏ hoặc ứng tuyển job.'
              : 'You are browsing as a guest. Sign in when you want to buy an asset, add it to your cart or apply for a job.'}
          </p>
          <button type="button" data-auth-intent="" onClick={requestSignIn}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-brand-cobalt text-white text-[13px] font-semibold hover:brightness-110 cursor-pointer">
            <LogIn className="w-4 h-4" strokeWidth={2} aria-hidden="true" />{vn ? 'Đăng nhập' : 'Sign in'}
          </button>
        </div>
      )}

      {body()}
    </div>
  );
}
