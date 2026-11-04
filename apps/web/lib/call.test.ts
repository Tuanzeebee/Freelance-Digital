import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from './api';
import { acceptCall, getCallState, handleCallEvent, hangUp, resetCallForTests, startCall, toggleMute } from './call';

vi.mock('./api', () => ({ api: vi.fn() }));

class FakeTrack {
  enabled = true;
  stopped = false;
  constructor(public kind: 'audio' | 'video') {}
  stop() { this.stopped = true; }
}
class FakeStream {
  tracks: FakeTrack[];
  constructor(tracks: FakeTrack[] = []) { this.tracks = tracks; }
  getTracks() { return this.tracks; }
  getAudioTracks() { return this.tracks.filter(t => t.kind === 'audio'); }
  getVideoTracks() { return this.tracks.filter(t => t.kind === 'video'); }
  addTrack(t: FakeTrack) { this.tracks.push(t); }
}
class FakePC {
  static last: FakePC;
  iceGatheringState = 'complete';
  connectionState = 'new';
  localDescription: { sdp: string } | null = null;
  remote: { type: string; sdp: string } | null = null;
  closed = false;
  ontrack: ((e: unknown) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  constructor(public config: unknown) { FakePC.last = this; }
  addTrack() {}
  addEventListener() {}
  removeEventListener() {}
  async createOffer() { return { type: 'offer', sdp: 'v=0 offer' }; }
  async createAnswer() { return { type: 'answer', sdp: 'v=0 answer' }; }
  async setLocalDescription(d: { sdp: string }) { this.localDescription = d; }
  async setRemoteDescription(d: { type: string; sdp: string }) { this.remote = d; }
  close() { this.closed = true; }
  connect() { this.connectionState = 'connected'; this.onconnectionstatechange?.(); }
}

let media: FakeStream;
const getUserMedia = vi.fn();
beforeEach(() => {
  media = new FakeStream([new FakeTrack('audio'), new FakeTrack('video')]);
  getUserMedia.mockImplementation(async () => media);
  vi.stubGlobal('RTCPeerConnection', FakePC);
  vi.stubGlobal('MediaStream', FakeStream);
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
  vi.mocked(api).mockImplementation(async (path: string) => {
    if (path === '/chat/calls/ice-servers') return { ice_servers: [{ urls: ['turn:t'], username: 'u', credential: 'c' }], ttl_seconds: 3600 };
    if (path.endsWith('/calls')) return { id: 'call-1' };
    return {};
  });
});
afterEach(() => { resetCallForTests(); vi.clearAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const peer = { id: 'peer', name: 'Peer' };

describe('calls', () => {
  it('caller: offers with TURN servers, connects on answer, hangs up and releases the camera', async () => {
    await startCall('conv', peer, 'video');
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true, video: true });
    expect((FakePC.last.config as { iceServers: unknown[] }).iceServers).toEqual([{ urls: ['turn:t'], username: 'u', credential: 'c' }]);
    expect(api).toHaveBeenCalledWith('/chat/conversations/conv/calls', { body: { media: 'video', sdp: 'v=0 offer' } });
    expect(getCallState()).toMatchObject({ phase: 'outgoing', callId: 'call-1' });

    handleCallEvent({ type: 'chat.call.answer', conversation_id: 'conv', from: 'peer', data: { call_id: 'call-1', sdp: 'v=0 answer' } });
    expect(getCallState().phase).toBe('connecting');
    await Promise.resolve();
    expect(FakePC.last.remote).toEqual({ type: 'answer', sdp: 'v=0 answer' });
    FakePC.last.connect();
    expect(getCallState().phase).toBe('active');

    toggleMute();
    expect(media.getAudioTracks()[0].enabled).toBe(false);
    await hangUp();
    expect(api).toHaveBeenLastCalledWith('/chat/conversations/conv/calls/call-1/end', { method: 'POST' });
    expect(media.getTracks().every(t => t.stopped)).toBe(true);
    expect(FakePC.last.closed).toBe(true);
    expect(getCallState()).toMatchObject({ phase: 'ended', endReason: 'ended' });
  });

  it('callee: rings, answers with its SDP, and a second call while busy is refused', async () => {
    handleCallEvent({ type: 'chat.call.invite', conversation_id: 'conv', from: 'peer', data: { call_id: 'call-9', media: 'audio', sdp: 'v=0 offer', caller: { name: 'Peer' } } });
    expect(getCallState()).toMatchObject({ phase: 'incoming', media: 'audio', peer: { id: 'peer', name: 'Peer' } });
    handleCallEvent({ type: 'chat.call.invite', conversation_id: 'other', from: 'x', data: { call_id: 'call-10', media: 'audio', sdp: 'v=0' } });
    expect(api).toHaveBeenCalledWith('/chat/conversations/other/calls/call-10/end', { method: 'POST' });
    expect(getCallState().callId).toBe('call-9');

    await acceptCall();
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true, video: false });
    expect(FakePC.last.remote).toEqual({ type: 'offer', sdp: 'v=0 offer' });
    expect(api).toHaveBeenCalledWith('/chat/conversations/conv/calls/call-9/answer', { body: { sdp: 'v=0 answer' } });
  });

  it('declining an incoming call ends it as declined', async () => {
    handleCallEvent({ type: 'chat.call.invite', conversation_id: 'conv', from: 'peer', data: { call_id: 'c2', media: 'video', sdp: 'v=0' } });
    await hangUp();
    expect(getCallState().endReason).toBe('declined');
    expect(api).toHaveBeenCalledWith('/chat/conversations/conv/calls/c2/end', { method: 'POST' });
  });

  it('the other side hanging up ends the call here, events for other calls are ignored', async () => {
    await startCall('conv', peer, 'audio');
    handleCallEvent({ type: 'chat.call.end', conversation_id: 'conv', from: 'peer', data: { call_id: 'someone-else', status: 'ended' } });
    expect(getCallState().phase).toBe('outgoing');
    handleCallEvent({ type: 'chat.call.end', conversation_id: 'conv', from: 'peer', data: { call_id: 'call-1', status: 'declined' } });
    expect(getCallState()).toMatchObject({ phase: 'ended', endReason: 'declined' });
    expect(media.getTracks().every(t => t.stopped)).toBe(true);
  });

  it('an unanswered call rings out after 45 seconds and is recorded as missed', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await startCall('conv', peer, 'audio');
    await vi.advanceTimersByTimeAsync(45_000);
    expect(getCallState().endReason).toBe('missed');
    expect(api).toHaveBeenLastCalledWith('/chat/conversations/conv/calls/call-1/end', { method: 'POST' });
  });

  it('says so when the microphone is blocked, without ringing anyone', async () => {
    getUserMedia.mockRejectedValueOnce(new DOMException('denied', 'NotAllowedError'));
    await startCall('conv', peer, 'audio');
    expect(getCallState().endReason).toBe('no-media');
    expect(api).not.toHaveBeenCalledWith('/chat/conversations/conv/calls', expect.anything());
  });

  it('a failed connection hangs up', async () => {
    await startCall('conv', peer, 'audio');
    FakePC.last.connectionState = 'failed';
    FakePC.last.onconnectionstatechange?.();
    expect(getCallState().endReason).toBe('failed');
  });
});
