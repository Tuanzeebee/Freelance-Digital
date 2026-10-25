// Local-only smoke test: creates three clearly named test accounts via registration/Mailhog.
// Does not print passwords, OTPs or tokens. Requires the local compose stack and Mailhog.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const base = process.env.CHAT_E2E_GATEWAY || 'http://127.0.0.1:8080/api/v1';
const mail = process.env.CHAT_E2E_MAILHOG || 'http://127.0.0.1:8025';
const run = randomUUID().slice(0, 8);
async function request(path, token, body, expected = 200) {
 const res = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body && { body: JSON.stringify(body) }) });
 const json = await res.json();
 assert.equal(res.status, expected, `${path}: ${json.error?.code || res.status}`);
 return json.data;
}
async function account(n) {
 const email = `chat-test-${run}-${n}@example.com`;
 const password = `Chat-Test-${randomUUID()}!9`;
 await request('/auth/register', null, { email, password, display_name: `Chat Test ${run} ${n}` }, 202);
 let otp;
 for (let i = 0; i < 20; i++) {
  const box = await (await fetch(`${mail}/api/v2/search?kind=to&query=${encodeURIComponent(email)}`)).json();
  otp = box.items?.[0]?.Content?.Body?.match(/:\s*(\d{6})\b/)?.[1];
  if (otp) break;
  await new Promise(resolve => setTimeout(resolve, 500));
 }
 assert.ok(otp, 'local verification mail missing');
 await request('/auth/verify-email', null, { email, otp });
 const login = await request('/auth/login', null, { email, password });
 const token = login.access_token;
 assert.ok(token, 'login token missing');
 return { token, id: JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).sub };
}
const [a, b, outsider] = await Promise.all([account(1), account(2), account(3)]);
const found = await request(`/chat/users?q=${encodeURIComponent(`Chat Test ${run}`)}`, a.token);
assert.ok(found.some(u => u.id === b.id));
const c = await request('/chat/conversations', a.token, { peer_id: b.id }, 201);
const reverse = await request('/chat/conversations', b.token, { peer_id: a.id }, 201);
assert.equal(c.id, reverse.id);
const wsURL = base.replace(/^http/, 'ws') + '/ws';
const socket = new WebSocket(wsURL, ['prova.v1', `bearer.${b.token}`]);
try {
 await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('socket failed')); setTimeout(() => reject(new Error('socket open timeout')), 5000).unref(); });
 // Gateway upgrades before it finishes connecting upstream; allow the hub to register.
 await new Promise(resolve => setTimeout(resolve, 500));
 const pushed = new Promise((resolve, reject) => {
  socket.onmessage = e => { if (JSON.parse(e.data).type === 'chat.changed') resolve(); };
  setTimeout(() => reject(new Error('chat realtime timeout')), 5000).unref();
 });
 const body = { body: `Chat smoke test ${run}`, client_id: randomUUID() };
 const message = await request(`/chat/conversations/${c.id}/messages`, a.token, body, 201);
 await pushed;
 const retry = await request(`/chat/conversations/${c.id}/messages`, a.token, body, 201);
 assert.equal(message.id, retry.id);
 const history = await request(`/chat/conversations/${c.id}/messages`, b.token);
 assert.equal(history.length, 1);
 assert.equal(history[0].body, body.body);
 await request(`/chat/conversations/${c.id}/messages`, outsider.token, null, 404);
 await request(`/chat/conversations/${c.id}/messages`, outsider.token, { body: 'denied', client_id: randomUUID() }, 404);
 await request(`/chat/conversations/${c.id}/read`, b.token, { sequence: message.sequence });
 const conversations = await request('/chat/conversations', a.token);
 assert.equal(conversations.find(row => row.id === c.id).peer_read, message.sequence);
 await request('/chat/conversations', null, null, 401);
 console.log('PASS: registration/login, search, canonical pair, send/history, retry, realtime, read receipt, outsider denial, unauthenticated denial.');
} finally { socket.close(); }
