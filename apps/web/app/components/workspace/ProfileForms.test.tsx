import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api, ApiError } from '../../../lib/api';
import ProfileSkillsEditor from './ProfileSkillsEditor';
import ProfileKycPanel from './ProfileKycPanel';
vi.mock('../../../lib/api', async original=>({...await original<typeof import('../../../lib/api')>(),api:vi.fn()}));
vi.mock('../../../lib/session',()=>({useSession:()=>({accountId:'self',roles:['FREELANCER']}),canSell:()=>true}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
function mount(child:React.ReactNode){render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>{child}</QueryClientProvider>);}
describe('profile API forms',()=>{
 it('saves catalog-backed skill identifiers instead of a local-only list',async()=>{
  vi.mocked(api).mockImplementation(async(path,opts)=>{
   if(path==='/skills')return [{id:'skill-react',name:'React',category:'programming'}];
   if(opts?.method==='PUT')return {skills:[]};
   return {id:'self',username:'self',skills:[]};
  });
  mount(<ProfileSkillsEditor lang="EN"/>);await screen.findByText('React');
  fireEvent.click(screen.getByRole('button',{name:'React'}));fireEvent.click(screen.getByRole('button',{name:'Save skills'}));
  await waitFor(()=>expect(api).toHaveBeenCalledWith('/profiles/me/skills',{method:'PUT',body:{skills:[{skill_id:'skill-react',level:'beginner',years:0}]}}));
 });
 it('submits the actual KYC file and refreshes the real submission status',async()=>{
  let submitted=false;
  vi.mocked(api).mockImplementation(async(_path,opts)=>{
   if(opts?.body instanceof FormData){submitted=true;return {submission_id:'kyc-1',status:'pending'};}
   if(submitted)return {status:'pending',submitted_at:'2026-10-25T00:00:00Z'};
   throw new ApiError(404,'KYC_NOT_FOUND','No submission');
  });
  mount(<ProfileKycPanel lang="EN"/>);const input=await screen.findByLabelText(/^front/);
  const file=new File(['test image payload'],'front.png',{type:'image/png'});
  fireEvent.change(input,{target:{files:[file]}});fireEvent.submit(input.closest('form')!);
  await screen.findByText('Status: pending');
  const call=vi.mocked(api).mock.calls.find(([,opts])=>opts?.body instanceof FormData);
  expect(call?.[0]).toBe('/profiles/me/kyc');const body=call?.[1]?.body as FormData;
  expect(body.get('doc_type')).toBe('cccd');expect(body.get('front')).toBe(file);
 });
});
