// Local-only smoke test for chat contexts, archive and typing (ADR-034). Creates two clearly named
// test accounts via registration/Mailhog; prints no passwords, OTPs or tokens.
// Run: node scripts/e2e_chat_context.mjs (local compose stack + Mailhog).
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { crc32 } from 'node:zlib';
const base = process.env.CHAT_E2E_GATEWAY || 'http://127.0.0.1:8080/api/v1';
const mail = process.env.CHAT_E2E_MAILHOG || 'http://127.0.0.1:8025';
const run = randomUUID().slice(0, 8);
async function request(path, token, body, expected = 200) {
  const res = await fetch(base + path, { method: body !== undefined ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body !== undefined && { body: JSON.stringify(body) }) });
  const json = await res.json();
  assert.equal(res.status, expected, `${path}: ${json.error?.code || res.status}`);
  return json.data;
}
async function account(n) {
  const email = `chat-ctx-test-${run}-${n}@example.com`;
  const password = `Chat-Test-${randomUUID()}!9`;
  await request('/auth/register', null, { email, password, display_name: `Chat Ctx Test ${run} ${n}` }, 202);
  let otp;
  for (let i = 0; i < 20 && !otp; i++) {
    const box = await (await fetch(`${mail}/api/v2/search?kind=to&query=${encodeURIComponent(email)}`)).json();
    otp = box.items?.[0]?.Content?.Body?.match(/:\s*(\d{6})\b/)?.[1];
    if (!otp) await new Promise(r => setTimeout(r, 500));
  }
  assert.ok(otp, 'local verification mail missing');
  await request('/auth/verify-email', null, { email, otp });
  const login = await request('/auth/login', null, { email, password });
  return { token: login.access_token, id: JSON.parse(Buffer.from(login.access_token.split('.')[1], 'base64url')).sub };
}
const [a, b] = await Promise.all([account(1), account(2)]);
const c = await request('/chat/conversations', a.token, { peer_id: b.id }, 201);

// Nothing shared yet: an empty list, and no conversation can be opened about someone else's things.
assert.deepEqual(await request(`/chat/conversations/${c.id}/contexts`, a.token), []);
await request('/chat/conversations', a.token, { context: { kind: 'asset', id: randomUUID() } }, 404);
await request('/chat/conversations', a.token, { context: { kind: 'wallet', id: randomUUID() } }, 400);
await request(`/chat/conversations/${c.id}/messages`, a.token, { body: 'x', client_id: randomUUID(), context: { kind: 'job', id: randomUUID() } }, 400);
await request(`/chat/conversations/${c.id}/contexts`, null, undefined, 401);

// Typing reaches the peer live, and only the peer.
const socket = new WebSocket(base.replace(/^http/, 'ws') + '/ws', ['prova.v1', `bearer.${b.token}`]);
try {
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('socket failed')); setTimeout(() => reject(new Error('socket open timeout')), 5000).unref(); });
  await new Promise(r => setTimeout(r, 500));
  const typed = new Promise((resolve, reject) => {
    socket.onmessage = e => { const m = JSON.parse(e.data); if (m.type === 'chat.typing') resolve(m); };
    setTimeout(() => reject(new Error('typing push timeout')), 5000).unref();
  });
  await request(`/chat/conversations/${c.id}/typing`, a.token, {}, 202);
  const event = await typed;
  assert.equal(event.conversation_id, c.id);
  assert.equal(event.from, a.id);
} finally { socket.close(); }

// Archive is per participant; a new message brings it back to the inbox.
await request(`/chat/conversations/${c.id}/archive`, a.token, { archived: true });
assert.ok(!(await request('/chat/conversations', a.token)).some(x => x.id === c.id));
assert.ok((await request('/chat/conversations?archived=true', a.token)).some(x => x.id === c.id && x.archived));
assert.ok((await request('/chat/conversations', b.token)).some(x => x.id === c.id));
const sent = await request(`/chat/conversations/${c.id}/messages`, b.token, { body: `ping ${run}`, client_id: randomUUID() }, 201);
assert.equal(sent.context, null);
assert.ok((await request('/chat/conversations', a.token)).some(x => x.id === c.id && !x.archived));
console.log('PASS: empty contexts, unshared/unknown context rejected, live typing to peer, per-user archive restored by a new message.');

// ---- attachments: presigned PUT, server-side type check + ClamAV, participant download ----
const sha = buf => createHash('sha256').update(buf).digest('hex');
async function attach(token, name, bytes) {
  const plan = await request(`/chat/conversations/${c.id}/attachments`, token, { file_name: name, size: bytes.length, sha256: sha(bytes) }, 201);
  const put = await fetch(plan.upload_url, { method: 'PUT', body: bytes });
  assert.ok(put.ok, `presigned PUT ${put.status}`);
  return plan.attachment.id;
}
async function complete(token, id, expected) {
  const res = await fetch(`${base}/chat/conversations/${c.id}/attachments/${id}/complete`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  const json = await res.json();
  assert.equal(res.status, expected, `complete: ${json.error?.code}`);
  return json;
}
// a real 1x1 PNG
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a1d6a4b40000000049454e44ae426082', 'hex');
const pngID = await attach(a.token, 'pixel.png', png);
const ready = (await complete(a.token, pngID, 200)).data;
assert.equal(ready.status, 'ready');
assert.equal(ready.mime, 'image/png');
const fileMsg = await request(`/chat/conversations/${c.id}/messages`, a.token, { body: '', client_id: randomUUID(), attachment_id: pngID }, 201);
assert.equal(fileMsg.attachment.id, pngID);
await request(`/chat/conversations/${c.id}/messages`, a.token, { body: 'again', client_id: randomUUID(), attachment_id: pngID }, 409);
const dl = await fetch(`${base}/chat/conversations/${c.id}/attachments/${pngID}/content`, { headers: { Authorization: `Bearer ${b.token}` } });
assert.equal(dl.status, 200);
assert.equal(dl.headers.get('content-type'), 'image/png');
assert.equal(dl.headers.get('x-content-type-options'), 'nosniff');
assert.deepEqual(Buffer.from(await dl.arrayBuffer()), png);
// an executable renamed to .pdf: the sniffed type does not match, rejected before the scanner
const fake = await attach(a.token, 'invoice.pdf', Buffer.from('MZ\x90\x00 not really a pdf'));
assert.equal((await complete(a.token, fake, 400)).error.code, 'ATTACHMENT_REJECTED');
// the EICAR test string inside a zip: only the virus scanner can catch it
const eicar = Buffer.from('X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*');
const zip = storedZip('readme.txt', eicar);
const virus = await attach(a.token, 'docs.zip', zip);
const scanned = await complete(a.token, virus, 400);
assert.equal(scanned.error.code, 'ATTACHMENT_REJECTED');
console.log('PASS: clean PNG uploaded, scanned, sent once and downloaded by the peer; disguised executable and EICAR zip rejected.');

// ---- calls: ICE servers with short-lived TURN credentials, invite/answer/end over the socket ----
const ice = await request('/chat/calls/ice-servers', a.token);
const turn = ice.ice_servers.find(s => s.urls.some(u => u.startsWith('turn:')));
assert.ok(turn && turn.username.endsWith(`:${a.id}`) && turn.credential, 'TURN credential missing');
const sdp = 'v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n';
const sockets = await Promise.all([a, b].map(async who => {
  const s = new WebSocket(base.replace(/^http/, 'ws') + '/ws', ['prova.v1', `bearer.${who.token}`]);
  await new Promise((resolve, reject) => { s.onopen = resolve; s.onerror = () => reject(new Error('socket failed')); setTimeout(() => reject(new Error('socket open timeout')), 5000).unref(); });
  return s;
}));
await new Promise(r => setTimeout(r, 500));
const next = (s, type) => new Promise((resolve, reject) => {
  s.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.type === type) resolve(m); });
  setTimeout(() => reject(new Error(`${type} timeout`)), 5000).unref();
});
try {
  const invited = next(sockets[1], 'chat.call.invite');
  const call = await request(`/chat/conversations/${c.id}/calls`, a.token, { media: 'video', sdp }, 201);
  const inv = await invited;
  assert.equal(inv.data.call_id, call.id);
  assert.equal(inv.data.sdp, sdp);
  await request(`/chat/conversations/${c.id}/calls/${call.id}/answer`, a.token, { sdp }, 404); // the caller cannot answer
  const answered = next(sockets[0], 'chat.call.answer');
  await request(`/chat/conversations/${c.id}/calls/${call.id}/answer`, b.token, { sdp });
  assert.equal((await answered).data.call_id, call.id);
  const ended = next(sockets[1], 'chat.call.end');
  await request(`/chat/conversations/${c.id}/calls/${call.id}/end`, a.token, {});
  assert.equal((await ended).data.status, 'ended');
  const history = await request(`/chat/conversations/${c.id}/messages`, b.token);
  assert.ok(history.some(m => m.call?.id === call.id && m.call.status === 'ended'));
  // a call nobody answers is a missed call in the callee's bell
  const missed = await request(`/chat/conversations/${c.id}/calls`, a.token, { media: 'audio', sdp }, 201);
  await request(`/chat/conversations/${c.id}/calls/${missed.id}/end`, a.token, {});
  const bell = await request('/me/notifications', b.token);
  assert.ok((bell.items ?? bell).some(n => n.kind === 'chat.call_missed'));
} finally { sockets.forEach(s => s.close()); }
console.log('PASS: TURN credentials, invite/answer/end delivered live, caller cannot answer, call messages and missed-call bell.');

/** A one-entry zip with no compression (enough for the scanner test, no dependency). */
function storedZip(name, data) {
  const n = Buffer.from(name);
  const crc = crc32(data);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(n.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
  central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(n.length, 28);
  const cdOffset = 30 + n.length + data.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + n.length, 12); end.writeUInt32LE(cdOffset, 16);
  return Buffer.concat([local, n, data, central, n, end]);
}
