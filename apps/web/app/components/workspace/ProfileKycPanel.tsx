'use client';
import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, errorMessage } from '../../../lib/api';
import { useSession } from '../../../lib/session';
interface Submission {status:string;submitted_at:string;reject_reason?:string}
export default function ProfileKycPanel({lang}:{lang:'VN'|'EN'}){
 const vn=lang==='VN';const account=useSession()?.accountId;const qc=useQueryClient();
 const query=useQuery({queryKey:['profiles','kyc',account],queryFn:async()=>{try{return await api<Submission>('/profiles/me/kyc');}catch(e){if(e instanceof ApiError&&e.code==='KYC_NOT_FOUND')return null;throw e;}},enabled:!!account,refetchInterval:30000});
 const [type,setType]=useState('cccd');const [files,setFiles]=useState<Record<string,File>>({});const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 const submit=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError('');try{const form=new FormData();form.set('doc_type',type);for(const [name,file]of Object.entries(files))form.set(name,file);await api('/profiles/me/kyc',{body:form});setFiles({});await qc.invalidateQueries({queryKey:['profiles']});}catch(e){setError(errorMessage(e,lang));}finally{setBusy(false);}};
 const status=query.data?.status||'none';
 return <section className="p-6 space-y-4 rounded-3xl border border-border-primary bg-bg-card"><h2 className="font-bold">{vn?'Xác minh danh tính (KYC)':'Identity verification (KYC)'}</h2>
 {query.isPending&&<p>{vn?'Đang tải trạng thái...':'Loading status...'}</p>}{query.isError&&<button onClick={()=>query.refetch()}>{vn?'Tải lỗi. Thử lại':'Loading failed. Retry'}</button>}
 {!query.isPending&&!query.isError&&<p>{vn?'Trạng thái':'Status'}: {status}</p>}{query.data?.reject_reason&&<p>{query.data.reject_reason}</p>}{error&&<p role="alert" className="text-rose-600">{error}</p>}
 {['none','rejected'].includes(status)&&!query.isPending&&!query.isError&&<form onSubmit={submit} className="space-y-4">
  <label className="block">{vn?'Loại giấy tờ':'Document type'}<select value={type} onChange={e=>setType(e.target.value)} className="block p-2 bg-bg-secondary"><option value="cccd">CCCD</option><option value="cmnd">CMND</option><option value="passport">Passport</option></select></label>
  {['front','back','selfie'].map(name=><label className="block" key={name}>{name}{name==='front'?' *':''}<input className="block" type="file" accept="image/png,image/jpeg,image/webp" required={name==='front'} disabled={busy} onChange={e=>{const file=e.target.files?.[0];if(file)setFiles(prev=>({...prev,[name]:file}));}}/></label>)}
  <button disabled={busy||!files.front} className="px-4 py-2 bg-blue-600 text-white rounded-xl">{vn?'Gửi xác minh':'Submit for verification'}</button>
 </form>}
 </section>;
}
