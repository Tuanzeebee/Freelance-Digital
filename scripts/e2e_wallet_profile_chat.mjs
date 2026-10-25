// Local smoke test. Keys and access tokens exist only in memory and are never printed.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
const base = process.env.CHAT_E2E_GATEWAY || 'http://127.0.0.1:8080/api/v1';
const run = randomUUID().slice(0, 8);
async function request(path, token, body, method = body ? 'POST' : 'GET', status = 200) {
 const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, ...(body && { body: JSON.stringify(body) }) });
 const json = await res.json();
 assert.equal(res.status, status, `${path}: ${json.error?.code || res.status}`);
 return json.data;
}
async function wallet(label) {
 const signer = privateKeyToAccount(generatePrivateKey());
 const { message } = await request('/auth/wallet/nonce', null, { address: signer.address, chainId: 43113 });
 const signature = await signer.signMessage({ message });
 const login = await request('/auth/wallet/verify', null, { message, signature });
 const token = login.access_token;
 assert.ok(token, 'wallet did not return session');
 const profile = await request('/profiles/me', token);
 const display_name = `Wallet Chat ${run} ${label}`;
 const contacts = { location:'Ha Noi',timezone:'Asia/Ho_Chi_Minh',contact_email:`profile-${run}-${label}@example.com`,github:'wallet-test',twitter:'wallet_test',telegram:'wallet_test',portfolio_url:'https://example.com/portfolio' };
 const saved = await request('/profiles/me', token, { display_name, ...contacts }, 'PATCH');
 assert.equal(saved.display_name, display_name);
 const me = await request('/me', token);
 assert.equal(me.account.display_name, display_name, 'account mirror was not updated');
 const persisted = await request('/profiles/me', token);
 assert.equal(persisted.display_name, display_name);
 for (const [field,value] of Object.entries(contacts)) assert.equal(persisted[field],value,`profile field ${field} not persisted`);
 const overview = await request('/profiles/me/overview', token);
 assert.equal(overview.reputation_score,null,'new wallet was given an invented reputation');
 assert.equal(overview.completed_projects,0);
 assert.ok(overview.activities.some(a=>a.kind==='PROFILE_UPDATED'),'profile history was not persisted');
 const publicProfile = await request(`/profiles/${encodeURIComponent(profile.username)}`,token);
 assert.equal(publicProfile.timezone,contacts.timezone);
 return { id: profile.id, token, address: signer.address };
}
const a = await wallet('A');
const b = await wallet('B');
const users = await request(`/chat/users?q=${encodeURIComponent(`Wallet Chat ${run}`)}`, a.token);
assert.ok(users.some(u => u.id === b.id), 'updated profile is not searchable in chat');
const midName = await request(`/chat/users?q=${encodeURIComponent(`Chat ${run}`)}`, a.token);
assert.ok(midName.some(u => u.id === b.id), 'middle words of a display name were not searchable');
const byWallet = await request(`/chat/users?q=${encodeURIComponent(b.address)}`, a.token);
assert.ok(byWallet.some(u => u.id === b.id), 'wallet address was not searchable');
const conversation = await request('/chat/conversations', a.token, { peer_id: b.id }, 'POST', 201);
const socket = new WebSocket(base.replace(/^http/, 'ws') + '/ws', ['prova.v1', `bearer.${b.token}`]);
let secondSocket;
async function until(check, label) {
 for (let i=0;i<40;i++) { if (await check()) return; await new Promise(resolve=>setTimeout(resolve,250)); }
 throw new Error(`Timeout: ${label}`);
}
async function peer() { return (await request('/chat/conversations',a.token)).find(c=>c.id===conversation.id).peer; }
try {
 await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('socket failed')); setTimeout(() => reject(new Error('socket timeout')), 5000).unref(); });
 await new Promise(resolve => setTimeout(resolve, 500));
 await until(async()=> (await peer()).online===true,'first socket online');
 secondSocket = new WebSocket(base.replace(/^http/, 'ws') + '/ws', ['prova.v1', `bearer.${b.token}`]);
 await new Promise((resolve,reject)=>{secondSocket.onopen=resolve;secondSocket.onerror=()=>reject(new Error('second socket failed'));setTimeout(()=>reject(new Error('second socket timeout')),5000).unref();});
 await new Promise(resolve=>setTimeout(resolve,500));
 socket.close();
 await new Promise(resolve=>setTimeout(resolve,500));
 assert.equal((await peer()).online,true,'closing one tab incorrectly marked the other offline');
 const firstSeen = Date.parse((await peer()).last_seen_at);
 // Exercise real gateway/server control pings, not just the initial Redis write.
 await new Promise(resolve=>setTimeout(resolve,31500));
 assert.equal((await peer()).online,true,'live socket lost presence during heartbeat');
 assert.ok(Date.parse((await peer()).last_seen_at)>firstSeen,'server pong did not refresh the Redis lease');
 const pushed = new Promise((resolve, reject) => { secondSocket.onmessage = e => { if (JSON.parse(e.data).type === 'chat.changed') resolve(); }; setTimeout(() => reject(new Error('chat push timeout')), 5000).unref(); });
 const bellPushed = new Promise((resolve,reject)=>{secondSocket.addEventListener('message',e=>{const event=JSON.parse(e.data);if(event.type==='notification'&&event.notification?.kind==='chat.message')resolve();});setTimeout(()=>reject(new Error('bell push timeout')),5000).unref();});
 const message = { body: `Wallet profile smoke ${run}`, client_id: randomUUID() };
 const saved = await request(`/chat/conversations/${conversation.id}/messages`, a.token, message, 'POST', 201);
 await pushed;
 await bellPushed;
 const retry = await request(`/chat/conversations/${conversation.id}/messages`, a.token, message, 'POST', 201);
 assert.equal(retry.id, saved.id);
 const bell=await request('/me/notifications',b.token);
 const notices=bell.items.filter(n=>n.kind==='chat.message'&&n.data.conversation_id===conversation.id);
 assert.equal(notices.length,1,'retry duplicated bell notification');
 assert.equal(bell.unread_count,1,'recipient bell badge missing');
 assert.equal(notices[0].data.sender_name,`Wallet Chat ${run} A`);
 assert.ok(!('body' in notices[0].data),'notification leaked private message body');
 assert.equal((await request('/me/notifications',a.token)).unread_count,0,'sender received own bell notification');
 assert.equal((await request(`/chat/conversations/${conversation.id}`,b.token)).peer.id,a.id,'deep link opened incorrect peer');
 const history = await request(`/chat/conversations/${conversation.id}/messages`, b.token);
 assert.equal(history.length, 1);
 assert.equal(history[0].body, message.body);
 await request(`/chat/conversations/${conversation.id}/read`, b.token, { sequence: saved.sequence });
 const afterRead=await request('/me/notifications',b.token);
 assert.equal(afterRead.unread_count,0,'reading chat did not clear bell');
 assert.ok(afterRead.items.find(n=>n.id===notices[0].id).read_at,'notification read timestamp missing');
 const list = await request('/chat/conversations', a.token);
 assert.equal(list.find(c => c.id === conversation.id).peer_read, saved.sequence);
 secondSocket.close();
 await until(async()=> (await peer()).online===false,'last socket offline');
 assert.ok(Date.parse((await peer()).last_seen_at)>Date.now()-30000,'offline peer lost last seen');
 console.log('PASS: SIWE profiles; chat and Redis presence; persisted chat bell notification, live bell push, no duplicate on retry, sender isolation, conversation deep link and synchronized read state.');
} finally { socket.close(); secondSocket?.close(); }
