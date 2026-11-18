'use client';

import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';

import { useAnalytics } from '@/lib/assets';
import { formatAVAX, formatVND } from '@/lib/format';

import {
  BackLink, EmptyState, ErrorBox, Lang, MyAssetPicker, PageHeader, Segmented, Shimmer, card, heading, t,
} from './ui';

interface AssetAnalyticsViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  assetId?: string;
  onBack: () => void;
}

const DAY = 86_400_000;
const day = (d: Date) => d.toISOString().slice(0, 10);
const pct = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '—');

type Totals = { views: number; uniques: number; previews: number; buys: number; sales: number; vnd: number; wei: bigint };
const zero = (): Totals => ({ views: 0, uniques: 0, previews: 0, buys: 0, sales: 0, vnd: 0, wei: BigInt(0) });

export default function AssetAnalyticsView({ lang, assetId, onBack }: AssetAnalyticsViewProps) {
  const [id, setId] = useState(assetId ?? '');
  const [range, setRange] = useState(30);
  const [now] = useState(() => Date.now());
  const to = day(new Date(now));
  const from = day(new Date(now - (range - 1) * DAY));
  const q = useAnalytics(from, to, id || undefined);

  // Rows are per asset per day → fold into per-day totals over every day of the range.
  const { days, total, hasData } = useMemo(() => {
    const byDay = new Map<string, Totals>();
    for (let i = range - 1; i >= 0; i--) byDay.set(day(new Date(now - i * DAY)), zero());
    for (const r of q.data ?? []) {
      const k = r.day.slice(0, 10);
      const d = byDay.get(k) ?? zero();
      d.views += r.views;
      d.uniques += r.unique_viewers;
      d.previews += r.preview_clicks;
      d.buys += r.buy_clicks;
      d.sales += r.sales;
      d.vnd += r.revenue_vnd;
      d.wei += BigInt(r.revenue_wei || '0');
      byDay.set(k, d);
    }
    const days = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b));
    const total = days.reduce(
      (s, [, d]) => ({ views: s.views + d.views, uniques: s.uniques + d.uniques, previews: s.previews + d.previews, buys: s.buys + d.buys, sales: s.sales + d.sales, vnd: s.vnd + d.vnd, wei: s.wei + d.wei }),
      zero(),
    );
    return { days, total, hasData: (q.data?.length ?? 0) > 0 };
  }, [q.data, range, now]);
  const peak = Math.max(1, ...days.map(([, d]) => d.views));
  const fmtDay = (d: string) => new Date(d).toLocaleDateString(lang === 'VN' ? 'vi-VN' : 'en-US', { day: '2-digit', month: '2-digit' });

  const funnel = [
    { k: t(lang, 'Lượt xem', 'Views'), v: total.views },
    { k: t(lang, 'Mở preview', 'Preview opens'), v: total.previews },
    { k: t(lang, 'Bấm mua', 'Buy clicks'), v: total.buys },
    { k: t(lang, 'Đã bán', 'Sales'), v: total.sales },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-16">
      <PageHeader
        back={<BackLink onClick={onBack}>{t(lang, 'Quay lại', 'Back')}</BackLink>}
        kicker={t(lang, 'Hiệu quả bán hàng', 'Sales performance')}
        title={t(lang, 'Thống kê tài sản', 'Asset analytics')}
        subtitle={t(lang, 'Số liệu tổng hợp mỗi giờ; lượt xem của chính bạn không được tính.', 'Figures roll up hourly; your own views are excluded.')}
      />

      <div className="flex flex-col md:flex-row md:items-end gap-4">
        <div className="w-full md:max-w-md space-y-1.5">
          <MyAssetPicker lang={lang} value={id} onChange={setId} filter={(a) => a.status === 'REGISTERED'} />
          {id && <button onClick={() => setId('')} className="text-xs font-semibold text-brand-cobalt hover:underline cursor-pointer">{t(lang, 'Xem tổng mọi tài sản', 'All assets combined')}</button>}
        </div>
        <div className="md:ml-auto">
          <Segmented
            id="range"
            ariaLabel={t(lang, 'Khoảng thời gian', 'Range')}
            value={range}
            onChange={setRange}
            options={[7, 30, 90].map((n) => ({ value: n, label: t(lang, `${n} ngày`, `${n} days`) }))}
          />
        </div>
      </div>

      {q.isLoading ? (
        <div className="grid md:grid-cols-3 gap-4">
          <Shimmer className="h-40 md:col-span-2 rounded-[1.25rem]" />
          <Shimmer className="h-40 rounded-[1.25rem]" />
          <Shimmer className="h-72 md:col-span-3 rounded-[1.25rem]" />
        </div>
      ) : q.error ? (
        <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />
      ) : !hasData ? (
        <EmptyState
          icon={BarChart3}
          title={t(lang, 'Chưa có dữ liệu trong khoảng này', 'No data in this range yet')}
          body={t(lang, 'Số liệu xuất hiện khi tài sản được niêm yết và có người xem. Dữ liệu cập nhật mỗi giờ.', 'Data appears once the asset is listed and viewed. It updates hourly.')}
        />
      ) : (
        <>
          <div className="grid md:grid-cols-[1.6fr_1fr] gap-4">
            <section className={`${card} p-6 md:p-7 flex flex-col justify-between gap-6`}>
              <div className="space-y-1">
                <p className="text-xs text-slate-500">{t(lang, 'Doanh thu', 'Revenue')} · {t(lang, `${range} ngày`, `${range} days`)}</p>
                <p className={`text-4xl font-extrabold tracking-tight tabular-nums ${heading}`}>{formatVND(total.vnd)}</p>
                {total.wei > BigInt(0) && <p className="text-sm font-mono tabular-nums text-slate-500">+ {formatAVAX(total.wei.toString())} testnet</p>}
              </div>
              <dl className="grid grid-cols-3 gap-4 pt-5 border-t border-slate-100 dark:border-white/[0.06]">
                <div><dt className="text-xs text-slate-500">{t(lang, 'Đơn bán', 'Sales')}</dt><dd className={`text-xl font-bold tabular-nums ${heading}`}>{total.sales}</dd></div>
                <div><dt className="text-xs text-slate-500">{t(lang, 'Người xem', 'Viewers')}</dt><dd className={`text-xl font-bold tabular-nums ${heading}`}>{total.uniques}</dd></div>
                <div><dt className="text-xs text-slate-500">{t(lang, 'Chuyển đổi', 'Conversion')}</dt><dd className="text-xl font-bold tabular-nums text-brand-cobalt">{pct(total.sales, total.views)}</dd></div>
              </dl>
            </section>

            <section className={`${card} p-6 space-y-4`}>
              <p className={`text-sm font-bold ${heading}`}>{t(lang, 'Phễu mua hàng', 'Purchase funnel')}</p>
              <ol className="space-y-3">
                {funnel.map((s, i) => (
                  <li key={s.k} className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-[13px]">
                      <span className="text-slate-600 dark:text-slate-300">{s.k}</span>
                      <span className="tabular-nums">
                        <b className={heading}>{s.v.toLocaleString()}</b>
                        {i > 0 && <span className="ml-2 text-xs text-slate-400">{pct(s.v, funnel[i - 1].v)}</span>}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-white/[0.05] overflow-hidden">
                      <div className="h-full rounded-full bg-brand-cobalt transition-[width] duration-700" style={{ width: `${(s.v / Math.max(1, funnel[0].v)) * 100}%`, opacity: 1 - i * 0.18 }} />
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </div>

          <section className={`${card} p-6 md:p-7`}>
            <div className="flex items-baseline justify-between mb-6">
              <p className={`text-sm font-bold ${heading}`}>{t(lang, 'Lượt xem theo ngày', 'Views per day')}</p>
              <p className="text-xs text-slate-500">{t(lang, 'Cao nhất', 'Peak')} <b className={`tabular-nums ${heading}`}>{peak}</b></p>
            </div>
            <div className="relative h-52">
              {[1, 0.5, 0].map((g) => (
                <span key={g} className="absolute inset-x-0 border-t border-dashed border-slate-100 dark:border-white/[0.05]" style={{ bottom: `${g * 100}%` }} />
              ))}
              <div className="relative h-full flex items-end gap-[3px]" role="img" aria-label={t(lang, 'Biểu đồ lượt xem', 'Views chart')}>
                {days.map(([d, v]) => (
                  <div key={d} className="group relative flex-1 h-full flex items-end">
                    <div
                      className="w-full rounded-t-[4px] bg-brand-cobalt/80 group-hover:bg-brand-cobalt transition-colors"
                      style={{ height: v.views ? `${Math.max(2, (v.views / peak) * 100)}%` : '2px', opacity: v.views ? 1 : 0.25 }}
                    />
                    <div className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block whitespace-nowrap rounded-lg bg-[#0A2540] text-white text-[11px] px-2.5 py-1.5 shadow-lg z-10">
                      <b>{fmtDay(d)}</b> · {v.views} {t(lang, 'xem', 'views')} · {v.sales} {t(lang, 'bán', 'sales')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-between text-[11px] font-mono text-slate-400 mt-2">
              <span>{fmtDay(days[0][0])}</span>
              <span>{fmtDay(days[days.length - 1][0])}</span>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
