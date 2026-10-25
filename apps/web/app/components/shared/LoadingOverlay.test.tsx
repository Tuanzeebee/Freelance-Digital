import React from 'react';
import { renderToString } from 'react-dom/server';
import { hydrateRoot, type Root } from 'react-dom/client';
import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LoadingOverlay from './LoadingOverlay';

const m=vi.hoisted(()=>({reduced:null as boolean|null}));
vi.mock('motion/react',()=>({
 useReducedMotion:()=>m.reduced,
 motion:{div:({initial,animate,transition,children,...props}:React.HTMLAttributes<HTMLDivElement>&{initial?:unknown;animate?:unknown;transition?:unknown})=>{
  void initial;void animate;void transition;
  return <div {...props}>{children}</div>;
 }},
}));
afterEach(()=>{m.reduced=null;vi.restoreAllMocks();});
describe('loading overlay hydration',()=>{
 it.each([true,false])('keeps server markup when browser reduced motion is %s',async reduced=>{
  const view=<LoadingOverlay message="Restoring session"/>;
  m.reduced=null;const html=renderToString(view);
  m.reduced=reduced;
  // SSR does not know the browser's preference. Both must render the same tree.
  expect(renderToString(view)).toBe(html);
  const container=document.createElement('div');container.innerHTML=html;document.body.appendChild(container);
  const recoverable=vi.fn();const errors=vi.spyOn(console,'error').mockImplementation(()=>{});
  let root:Root|undefined;
  try{
   await act(async()=>{root=hydrateRoot(container,view,{onRecoverableError:recoverable});});
   expect(recoverable).not.toHaveBeenCalled();
   expect(errors).not.toHaveBeenCalled();
   expect(container.querySelector('[role="status"]')?.textContent).toBe('Restoring session');
  }finally{await act(async()=>{root?.unmount();});container.remove();}
 });
});
