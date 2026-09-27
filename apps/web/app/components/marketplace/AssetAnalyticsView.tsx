'use client';

import React, { useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';

import { useAnalytics } from '@/lib/assets';
import { formatAVAX, formatVND } from '@/lib/format';

import { Empty, ErrorBox, Lang, MyAssetPicker, card, input, label, t } from './ui';

interface AssetAnalyticsViewProps {
  lang: Lang;
  theme?: 'light' | 'dark';
  assetId?: string;
  onBack: () => void;
}

const day = (d: Date) => d.toISOString().slice(0, 10);

export default function AssetAnalyticsView({ lang, assetId, onBack }: AssetAnalyticsViewProps) {
  const [id, setId] = useState(assetId ?? '');
  const [range, setRange] = useState(30);
  const [now] = useState(() => Date.now());
  const to = day(new Date(now));
  const from = day(new Date(now - (range - 1) * 86_400_000));
  const q = useAnalytics(from, to, id || undefined);

  // Rows are per asset per day → fold into per-day totals.
  const { days, total } = useMemo(() => {
    const byDay = new Map<string, { views: number; uniques: number; previews: number; buys: number; sales: number; vnd: number; wei: bigint }>();
    for (const r of q.data ?? []) {
      const k = r.day.slice(0, 10);
      const d = byDay.get(k) ?? { views: 0, uniques: 0, previews: 0, buys: 0, sales: 0, vnd: 0, wei: BigInt(0) };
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
      { views: 0, uniques: 0, previews: 0, buys: 0, sales: 0, vnd: 0, wei: BigInt(0) },
    );
    return { days, total };
  }, [q.data]);
  const peak = Math.max(1, ...days.map(([, d]) => d.views));

  const stat = (k: string, v: string | number) => (
    <div className={`${card} p-4`}>
      <p className={label}>{k}</p>
      <p className="text-lg font-extrabold text-slate-900 dark:text-white">{v}</p>
    </div>
  );

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <button onClick={onBack} className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-500 hover:text-blue-600 cursor-pointer">
        <ArrowLeft className="w-4 h-4" /> {t(lang, 'Quay lại', 'Back')}
      </button>
      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">{t(lang, 'Thống kê tài sản', 'Asset analytics')}</h1>
      <div className="grid sm:grid-cols-[1fr_180px] gap-3">
        <div className="space-y-2">
          <MyAssetPicker lang={lang} value={id} onChange={setId} filter={(a) => a.status === 'REGISTERED'} />
          {id && <button onClick={() => setId('')} className="text-[11px] font-extrabold text-blue-600 hover:underline cursor-pointer">{t(lang, 'Xem tất cả tài sản', 'All assets')}</button>}
        </div>
        <select className={input} value={range} onChange={(e) => setRange(Number(e.target.value))} aria-label={t(lang, 'Khoảng thời gian', 'Range')}>
          <option value={7}>{t(lang, '7 ngày', '7 days')}</option>
          <option value={30}>{t(lang, '30 ngày', '30 days')}</option>
          <option value={90}>{t(lang, '90 ngày', '90 days')}</option>
        </select>
      </div>

      {q.isLoading ? (
        <div className={`${card} h-64 animate-pulse`} />
      ) : q.error ? (
        <ErrorBox lang={lang} error={q.error} onRetry={() => q.refetch()} />
      ) : days.length === 0 ? (
        <Empty>{t(lang, 'Chưa có dữ liệu trong khoảng này (số liệu được tổng hợp mỗi giờ).', 'No data in this range yet (figures roll up hourly).')}</Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {stat(t(lang, 'Lượt xem', 'Views'), total.views)}
            {stat(t(lang, 'Mở preview', 'Preview opens'), total.previews)}
            {stat(t(lang, 'Bấm mua', 'Buy clicks'), total.buys)}
            {stat(t(lang, 'Đã bán', 'Sales'), total.sales)}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {stat(t(lang, 'Doanh thu VND', 'Revenue VND'), formatVND(total.vnd))}
            {stat(t(lang, 'Doanh thu AVAX', 'Revenue AVAX'), formatAVAX(total.wei.toString()))}
          </div>
          <div className={`${card} p-5`}>
            <p className={label}>{t(lang, 'Lượt xem theo ngày', 'Views per day')}</p>
            <div className="flex items-end gap-1 h-40 mt-3" role="img" aria-label={t(lang, 'Biểu đồ lượt xem', 'Views chart')}>
              {days.map(([d, v]) => (
                <div key={d} className="flex-1 bg-blue-600/80 rounded-t" style={{ height: `${(v.views / peak) * 100}%` }} title={`${d}: ${v.views}`} />
              ))}
            </div>
            <div className="flex justify-between text-[10px] text-slate-400 mt-1"><span>{days[0][0]}</span><span>{days[days.length - 1][0]}</span></div>
          </div>
        </>
      )}
    </div>
  );
}
