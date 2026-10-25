import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, setAccessToken } from './api';
afterEach(()=>{vi.unstubAllGlobals();setAccessToken(null);});
describe('profile multipart requests',()=>{
 it('uploads actual file bytes without forcing JSON content type',async()=>{
  const request=vi.fn().mockResolvedValue(new Response(JSON.stringify({success:true,data:{avatar_urls:{md:'https://example.com/avatar.jpg'}}}),{status:200}));
  vi.stubGlobal('fetch',request);setAccessToken('test-token');const body=new FormData();body.set('file',new File(['image bytes'],'avatar.png',{type:'image/png'}));
  await api('/profiles/me/avatar',{body});
  expect(request.mock.calls[0][1].body).toBe(body);expect(request.mock.calls[0][1].headers['Content-Type']).toBeUndefined();expect(request.mock.calls[0][1].headers.Authorization).toBe('Bearer test-token');
 });
});
