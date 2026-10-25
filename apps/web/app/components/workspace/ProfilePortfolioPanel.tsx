'use client';
import React, { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { profileExplorer } from '../../../lib/profile';
interface Item {id:string;kind:string;title?:string;thumbnail_url?:string;token_id?:string;tx_hash?:string;chain_id?:number;occurred_at?:string}
interface Review {id:string;reviewer_username?:string;reviewer_display_name?:string;rating:number;comment?:string;created_at:string}
export default function ProfilePortfolioPanel({username,account,lang}:{username:string;account:string;lang:'VN'|'EN'}){
 const vn=lang==='VN';const [tab,setTab]=useState('all');
 const items=useInfiniteQuery({queryKey:['profiles','portfolio',account,username],initialPageParam:0,
  queryFn:({pageParam})=>api<{items:Item[]}>(`/profiles/${encodeURIComponent(username)}/portfolio?limit=20&offset=${pageParam}`),getNextPageParam:(page,pages)=>page.items.length===20?pages.length*20:undefined});
 const reviews=useInfiniteQuery({queryKey:['profiles','reviews',account,username],initialPageParam:0,enabled:tab==='ratings',
  queryFn:({pageParam})=>api<{reviews:Review[]}>(`/profiles/${encodeURIComponent(username)}/reviews?limit=20&offset=${pageParam}`),getNextPageParam:(page,pages)=>page.reviews.length===20?pages.length*20:undefined});
 const query=tab==='ratings'?reviews:items;
 const all=items.data?.pages.flatMap(p=>p.items)||[];
 const filtered=all.filter(it=>tab==='all'||(tab==='nfts'?it.kind==='nft_owned':it.kind==='asset_sold'));
 return <section className="p-6 rounded-3xl border border-border-primary bg-bg-card space-y-5">
  <h2 className="font-bold">Portfolio &amp; {vn?'đánh giá':'reviews'}</h2>
  <div className="flex gap-3 flex-wrap">{[['all',vn?'Tất cả':'All'],['completed',vn?'Tài sản đã bán':'Assets sold'],['nfts','NFT'],['ratings',vn?'Đánh giá':'Reviews']].map(([key,label])=><button key={key} onClick={()=>setTab(key)} className={`px-3 py-2 rounded-xl ${tab===key?'bg-blue-600 text-white':'bg-bg-secondary'}`}>{label}</button>)}</div>
  {query.isPending && <p>{vn?'Đang tải...':'Loading...'}</p>}{query.isError&&<button onClick={()=>query.refetch()}>{vn?'Tải lỗi. Thử lại':'Loading failed. Retry'}</button>}
  {tab==='ratings'?<div className="space-y-4">{reviews.data?.pages.flatMap(p=>p.reviews).map(r=><article key={r.id} className="border-b border-border-primary pb-3"><p className="font-bold">{r.reviewer_display_name||r.reviewer_username} · {r.rating}/5</p><p>{r.comment}</p><time className="text-xs text-text-muted">{new Date(r.created_at).toLocaleString()}</time></article>)}{reviews.data?.pages[0].reviews.length===0&&<p>{vn?'Chưa có đánh giá.':'No reviews yet.'}</p>}</div>:<div className="grid sm:grid-cols-2 gap-4">{filtered.map(it=>{const link=profileExplorer(it.chain_id,it.tx_hash);return <article key={it.id} className="p-4 rounded-2xl border border-border-primary">{it.thumbnail_url&&<img src={it.thumbnail_url} alt="" className="w-full h-36 object-cover rounded-xl mb-3"/>}<h3 className="font-bold">{it.title||it.kind}</h3>{it.token_id&&<p className="font-mono text-sm">NFT #{it.token_id}</p>}{it.occurred_at&&<time className="text-xs text-text-muted">{new Date(it.occurred_at).toLocaleString()}</time>}{link&&<a className="block text-blue-600" href={link} target="_blank" rel="noopener noreferrer">{vn?'Xác minh trên blockchain':'Verify on chain'}</a>}</article>})}{!items.isPending&&filtered.length===0&&<p>{vn?'Chưa có dữ liệu trong nhóm này.':'No items in this category yet.'}</p>}</div>}
  {query.hasNextPage&&<button disabled={query.isFetchingNextPage} onClick={()=>query.fetchNextPage()} className="text-blue-600">{vn?'Tải thêm':'Load more'}</button>}
 </section>;
}
