// Run against a headless browser with a dedicated test profile and CDP port 9231.
import assert from 'node:assert/strict';
const cdp=process.env.HYDRATION_TEST_CDP||'http://127.0.0.1:9231';
const tab=await fetch(cdp+'/json/new?about:blank',{method:'PUT'}).then(r=>r.json());
assert.ok(tab.webSocketDebuggerUrl,'No test browser page');
const ws=new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
let id=0;const pending=new Map();const errors=[];
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(m.error)p?.reject(new Error(m.error.message));else p?.resolve(m.result);}
 if(m.method==='Runtime.executionContextsCleared')errors.length=0;
 if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);
 if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push(m.params.args.map(x=>x.value||x.description||'').join(' '));
};
function send(method,params={}){return new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params}));});}
try{
 await send('Runtime.enable');await send('Page.enable');
 if(process.env.HYDRATION_TEST_EXTRA_NODE==='1')await send('Page.addScriptToEvaluateOnNewDocument',{source:`new MutationObserver((_,observer)=>{const root=document.getElementById('prova-root');if(root){window.__hydrationTestOriginalRoot=root;const foreign=document.createElement('div');foreign.id='hydration-test-external-node';root.before(foreign);observer.disconnect();}}).observe(document,{childList:true,subtree:true});`});
 if(process.env.HYDRATION_TEST_ANONYMOUS==='1')await send('Network.clearBrowserCookies');
 if(process.env.HYDRATION_TEST_WALLET==='1'){
  // A generated test wallet and refresh cookie stay in memory/the isolated profile.
  const {generatePrivateKey,privateKeyToAccount}=await import('viem/accounts');
  const signer=privateKeyToAccount(generatePrivateKey());
  const origin=new URL(process.env.HYDRATION_TEST_URL||'http://127.0.0.1:3000').origin;
  const post=(path,body)=>fetch(origin+'/api/v1'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Client-Type':'web'},body:JSON.stringify(body)});
  const nonce=await post('/auth/wallet/nonce',{address:signer.address,chainId:43113}).then(r=>r.json());assert.ok(nonce.success,'SIWE nonce failed');
  const signature=await signer.signMessage({message:nonce.data.message});
  const response=await post('/auth/wallet/verify',{message:nonce.data.message,signature});const login=await response.json();assert.ok(login.success,'SIWE login failed');
  const cookie=response.headers.getSetCookie().find(c=>c.startsWith('refresh_token='));assert.ok(cookie,'No refresh cookie');
  const pair=cookie.split(';')[0];const split=pair.indexOf('=');
  await send('Network.setCookie',{name:pair.slice(0,split),value:pair.slice(split+1),url:origin,path:'/api/v1/auth',httpOnly:true,secure:true,sameSite:'Strict'});
 }
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:process.env.HYDRATION_TEST_REDUCED_MOTION==='1'?'reduce':'no-preference'}]});
 await send('Page.addScriptToEvaluateOnNewDocument',{source:process.env.HYDRATION_TEST_SAVED_PROFILE==='1'?`try{localStorage.setItem('theme','dark');localStorage.setItem('prova_auth_user',JSON.stringify({fullName:'Hydration Test',email:'',role:'freelancer'}));}catch{}`:`try{localStorage.removeItem('theme');localStorage.removeItem('prova_auth_user');}catch{}`});
 await send('Page.navigate',{url:process.env.HYDRATION_TEST_URL||'http://127.0.0.1:3000'});
 for(let attempt=0;attempt<=Number(process.env.HYDRATION_TEST_RELOADS||0);attempt++){
 if(attempt)await send('Page.reload');
 await new Promise(r=>setTimeout(r,8000));
 // The DOM fiber marker is inspected only by this test, to distinguish actual
 // hydration from merely observing static HTML before JavaScript has executed.
 const state=await send('Runtime.evaluate',{expression:`JSON.stringify({ready:document.readyState,root:!!document.getElementById('prova-root'),hydrated:Object.getOwnPropertyNames(document.getElementById('prova-root')||{}).some(k=>k.startsWith('__reactFiber$')),header:!!document.querySelector('header'),originalRootPreserved:!window.__hydrationTestOriginalRoot||window.__hydrationTestOriginalRoot===document.getElementById('prova-root'),signedIn:localStorage.getItem('prova_auth_user')!==null,overlay:!!document.querySelector('nextjs-portal')?.shadowRoot?.querySelector('[data-nextjs-dialog]')})`,returnByValue:true});
 console.log(state.result.value);
 const rendered=JSON.parse(state.result.value);assert.ok(rendered.root,'Application did not render');assert.equal(rendered.ready,'complete');assert.equal(rendered.overlay,false,'Next error overlay visible');
 assert.ok(rendered.hydrated,'Client effects did not mount after hydration');
 assert.ok(rendered.originalRootPreserved,'React discarded the original server-rendered root');
 if(process.env.HYDRATION_TEST_ANONYMOUS==='1')assert.equal(rendered.signedIn,false,'Test must remain signed out');
 if(!new URL(process.env.HYDRATION_TEST_URL||'http://127.0.0.1:3000').searchParams.get('v'))assert.ok(rendered.header,'Homepage header did not mount');
 const hydration=errors.filter(s=>/hydration|server html|server-rendered|did not match|initial UI/i.test(s));
 console.log(JSON.stringify({hydrationErrors:hydration.map(s=>s.split('\n').slice(0,8).join('\n')),otherErrors:errors.filter(s=>!hydration.includes(s))},null,2));
 assert.equal(hydration.length,0,'Hydration failed');
 if(process.env.HYDRATION_TEST_WALLET==='1'){
  const auth=await send('Runtime.evaluate',{expression:`localStorage.getItem('prova_auth_user')!==null`,returnByValue:true});
  assert.equal(auth.result.value,true,'Browser session did not restore');
 }
 }
}finally{ws.close();await fetch(`${cdp}/json/close/${tab.id}`);}
