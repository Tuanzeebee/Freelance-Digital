'use client';
import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../../lib/api';
import { canSell, useSession } from '../../../lib/session';
import { MY_PROFILE_KEY, useMyProfile } from '../../../lib/profile';
interface Skill {id:string;name:string;category:string}
export default function ProfileSkillsEditor({lang}:{lang:'VN'|'EN'}){
 const vn=lang==='VN';const session=useSession();const profile=useMyProfile();const qc=useQueryClient();
 const catalog=useQuery({queryKey:['skills','catalog'],queryFn:()=>api<Skill[]>('/skills')});
 const [draft,setDraft]=useState<string[]|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const selected=draft??profile.data?.skills?.map(s=>s.skill_id||'').filter(Boolean)??[];
 const save=async()=>{setBusy(true);setError('');try{
  await api('/profiles/me/skills',{method:'PUT',body:{skills:selected.map(skill_id=>{const existing=profile.data?.skills?.find(s=>s.skill_id===skill_id);return {skill_id,level:existing?.level||'beginner',years:existing?.years||0};})}});
  await qc.invalidateQueries({queryKey:MY_PROFILE_KEY});setDraft(null);
 }catch(e){setError(errorMessage(e,lang));}finally{setBusy(false);}};
 return <section className="p-6 space-y-4 rounded-3xl border border-border-primary bg-bg-card"><h2 className="font-bold">{vn?'Kỹ năng':'Skills'}</h2>
 {error&&<p role="alert" className="text-rose-600">{error}</p>}
 {(catalog.isPending||profile.isPending)&&<p>{vn?'Đang tải...':'Loading...'}</p>}
 {catalog.isError&&<button onClick={()=>catalog.refetch()}>{vn?'Tải lỗi. Thử lại':'Loading failed. Retry'}</button>}
 <div className="flex flex-wrap gap-3">{catalog.data?.map(skill=><label key={skill.id} className="p-3 rounded-xl border border-border-primary"><input type="checkbox" checked={selected.includes(skill.id)} disabled={busy||!canSell(session)} onChange={e=>setDraft(e.target.checked?[...selected,skill.id]:selected.filter(id=>id!==skill.id))}/> {skill.name}</label>)}</div>
 {canSell(session)?<button onClick={save} disabled={busy||selected.length>20} className="px-4 py-2 rounded-xl bg-blue-600 text-white">{vn?'Lưu kỹ năng':'Save skills'}</button>:<p>{vn?'Kỹ năng chuyên môn dành cho vai trò Freelancer.':'Professional skills apply to the Freelancer role.'}</p>}
 </section>;
}
