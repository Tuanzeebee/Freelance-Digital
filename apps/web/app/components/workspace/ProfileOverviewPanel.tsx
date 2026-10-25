'use client';
import React from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { formatProfileMoney, profileExplorer } from '../../../lib/profile';
import type { ProfileOverview } from '../../../lib/profile';

export default function ProfileOverviewPanel({ account, lang, onOpen }: { account: string; lang: 'VN' | 'EN'; onOpen: (tab: 'wallets' | 'security' | 'kyc') => void }) {
 const vn = lang === 'VN';
 const query = useInfiniteQuery({ queryKey: ['profiles','overview',account], initialPageParam: '',
  queryFn: ({ pageParam }) => api<ProfileOverview>('/profiles/me/overview' + (pageParam ? '?cursor='+encodeURIComponent(pageParam) : '')),
  getNextPageParam: page => page.next_cursor || undefined, refetchInterval: 30000 });
 const data = query.data?.pages[0];
 if (query.isPending) return <p role="status">{vn ? 'Đang tải thống kê và lịch sử...' : 'Loading statistics and history...'}</p>;
 if (query.isError || !data) return <button onClick={() => query.refetch()}>{vn ? 'Không tải được thống kê. Thử lại' : 'Could not load statistics. Retry'}</button>;
 const cards = [
  [vn ? 'Đánh giá' : 'Rating', data.review_count ? data.rating_average + ' / 5' : (vn ? 'Chưa có đánh giá' : 'No reviews yet')],
  [vn ? 'Giao dịch hoàn tất' : 'Completed transactions', String(data.completed_projects)],
  [vn ? 'Thu nhập Escrow' : 'Escrow earnings', data.earnings.map(e => formatProfileMoney(e.currency,e.amount)).join(' · ') || (data.unknown_earnings ? '—' : '0')],
  [vn ? 'NFT sở hữu' : 'NFTs owned', String(data.nfts_owned)],
 ];
 const points = data.reputation_history;
 const line = points.map((p,i)=>`${points.length===1 ? 50 : i*100/(points.length-1)},${100-p.score}`).join(' ');
 const labels: Record<string,string> = {
  PROFILE_UPDATED: vn ? 'Cập nhật hồ sơ' : 'Profile updated',
  PROFILE_PORTFOLIO_ADDED: vn ? 'Thêm tài sản vào portfolio' : 'Asset added to portfolio',
  PROFILE_PORTFOLIO_REMOVED: vn ? 'Tài sản rời portfolio' : 'Asset left portfolio',
  'review.received': vn ? 'Nhận đánh giá giao dịch' : 'Transaction review received',
  'escrow.completed': vn ? 'Giao dịch Escrow hoàn tất' : 'Escrow transaction completed',
 };
 const activities = [...new Map(query.data!.pages.flatMap(p=>p.activities).map(a=>[a.id,a])).values()];
 return <div className="space-y-6">
  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
   <button onClick={()=>onOpen('wallets')} className="p-4 rounded-2xl border border-border-primary text-left">{data.linked_wallets} {vn ? 'ví đã liên kết' : 'linked wallets'}</button>
   <button onClick={()=>onOpen('security')} className="p-4 rounded-2xl border border-border-primary text-left">{data.totp_enabled ? (vn ? '2FA đang bật' : '2FA enabled') : (vn ? '2FA chưa bật' : '2FA not enabled')}</button>
   <button onClick={()=>onOpen('kyc')} className="p-4 rounded-2xl border border-border-primary text-left">{vn ? 'Trạng thái xác minh KYC' : 'KYC verification status'}</button>
  </div>
  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{cards.map(([title,value])=><div key={title} className="p-5 rounded-3xl bg-bg-card border border-border-primary"><p className="text-xs text-text-muted">{title}</p><p className="mt-3 font-bold text-xl break-words">{value}</p></div>)}</div>
  {data.unknown_earnings>0 && <p className="text-sm text-text-muted">{vn ? `${data.unknown_earnings} giao dịch cũ chưa có dữ liệu số tiền, chưa cộng vào thu nhập.` : `${data.unknown_earnings} older transactions have no amount data and are excluded from earnings.`}</p>}
  <div className="grid lg:grid-cols-2 gap-6">
   <section className="p-6 rounded-3xl border border-border-primary bg-bg-card">
    <h2 className="font-bold">{vn ? 'Điểm uy tín' : 'Reputation score'}</h2>
    <p className="text-4xl font-bold my-4">{data.reputation_score === null ? (vn ? 'Chưa đủ dữ liệu' : 'Not enough data') : `${data.reputation_score}/100`}</p>
    <p className="text-xs text-text-muted">{vn ? 'Điểm = trung bình đánh giá từ giao dịch đã xác minh × 20. Không tính đánh giá đã bị ẩn.' : 'Score = average verified transaction rating × 20. Hidden reviews are excluded.'}</p>
    {points.length>0 && <svg role="img" aria-label={vn ? 'Lịch sử điểm uy tín' : 'Reputation history'} viewBox="0 0 100 110" className="w-full h-36 mt-4"><polyline points={line} fill="none" stroke="#0052FF" strokeWidth="2" vectorEffect="non-scaling-stroke" />{points.map((p,i)=><circle key={p.at} cx={points.length===1 ? 50 : i*100/(points.length-1)} cy={100-p.score} r="1.5" fill="#0052FF"><title>{new Date(p.at).toLocaleDateString()}: {p.score}/100</title></circle>)}</svg>}
   </section>
   <section className="p-6 rounded-3xl border border-border-primary bg-bg-card">
    <h2 className="font-bold mb-4">{vn ? 'Lịch sử hoạt động' : 'Activity history'}</h2>
    {activities.length===0 && <p>{vn ? 'Chưa có hoạt động.' : 'No activity yet.'}</p>}
    <ol className="space-y-4">{activities.map(a=>{const link=profileExplorer(a.chain_id,a.tx_hash);return <li key={a.id} className="border-b border-border-primary pb-3"><p className="font-semibold text-sm">{labels[a.kind] || a.kind}</p>{a.title && <p className="text-sm break-words">{a.title}</p>}<time className="text-xs text-text-muted">{new Date(a.at).toLocaleString(vn?'vi-VN':'en-US')}</time>{link && <a className="block text-blue-600 text-sm" href={link} target="_blank" rel="noopener noreferrer">{vn?'Xem giao dịch':'View transaction'}</a>}</li>})}</ol>
    {query.hasNextPage && <button className="mt-4 text-blue-600" disabled={query.isFetchingNextPage} onClick={()=>query.fetchNextPage()}>{vn?'Tải hoạt động cũ hơn':'Load older activity'}</button>}
   </section>
  </div>
 </div>;
}
