import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import ProfileSkillsEditor from './ProfileSkillsEditor';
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
});
