'use client';
// 1:1 voice/video calls (ADR-034). Media goes browser to browser over WebRTC (through TURN when
// there is no direct path); the server only relays the offer/answer and keeps the call record.
// One call at a time per tab: the state lives here, outside React, so it survives tab switches.
import { useSyncExternalStore } from 'react';
import { api } from './api';
import type { ChatSocketEvent } from './chat';

export type CallMedia = 'audio' | 'video';
export type CallPhase = 'idle' | 'outgoing' | 'incoming' | 'connecting' | 'active' | 'ended';
export type CallEnd = 'ended' | 'declined' | 'missed' | 'failed' | 'busy' | 'no-media' | 'unavailable';
export interface CallPeer { id: string; name: string; avatar_url?: string }
export interface CallState {
  phase: CallPhase;
  callId?: string;
  conversationId?: string;
  peer?: CallPeer;
  media?: CallMedia;
  local?: MediaStream;
  remote?: MediaStream;
  muted: boolean;
  cameraOff: boolean;
  startedAt?: number;
  endReason?: CallEnd;
  /** the caller's offer, kept until the callee answers */
  offer?: string;
}

const IDLE: CallState = { phase: 'idle', muted: false, cameraOff: false };
const RING_MS = 45_000;
const ICE_GATHER_MS = 2_500;
const ENDED_SHOW_MS = 3_000;

let state: CallState = IDLE;
const listeners = new Set<() => void>();
function set(patch: Partial<CallState>) {
  state = { ...state, ...patch };
  listeners.forEach(l => l());
}
function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
export function getCallState() { return state; }
export function useCall(): CallState { return useSyncExternalStore(subscribe, getCallState, () => IDLE); }
export function callsSupported() {
  return typeof window !== 'undefined' && typeof window.RTCPeerConnection === 'function' && !!navigator.mediaDevices?.getUserMedia;
}

let pc: RTCPeerConnection | null = null;
let ringTimer: ReturnType<typeof setTimeout> | undefined;
let endTimer: ReturnType<typeof setTimeout> | undefined;
let ice: { servers: RTCIceServer[]; until: number } | null = null;

async function iceServers(): Promise<RTCIceServer[]> {
  if (ice && ice.until > Date.now()) return ice.servers;
  const r = await api<{ ice_servers: { urls: string[]; username?: string; credential?: string }[]; ttl_seconds: number }>('/chat/calls/ice-servers');
  // refresh a minute early: a TURN credential must still be valid when the call starts
  ice = { servers: r.ice_servers, until: Date.now() + Math.max(0, r.ttl_seconds - 60) * 1000 };
  return ice.servers;
}

/** Non-trickle ICE: wait for candidates (bounded), then send one complete SDP. */
function gathered(p: RTCPeerConnection): Promise<void> {
  if (p.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise(resolve => {
    const done = () => { clearTimeout(t); p.removeEventListener('icegatheringstatechange', check); resolve(); };
    const check = () => { if (p.iceGatheringState === 'complete') done(); };
    const t = setTimeout(done, ICE_GATHER_MS);
    p.addEventListener('icegatheringstatechange', check);
  });
}

async function connect(media: CallMedia) {
  const local = await navigator.mediaDevices.getUserMedia({ audio: true, video: media === 'video' });
  const peer = new RTCPeerConnection({ iceServers: await iceServers() });
  pc = peer;
  const remote = new MediaStream();
  local.getTracks().forEach(t => peer.addTrack(t, local));
  peer.ontrack = e => { (e.streams[0]?.getTracks() ?? [e.track]).forEach(t => { if (!remote.getTracks().includes(t)) remote.addTrack(t); }); set({ remote }); };
  peer.onconnectionstatechange = () => {
    if (pc !== peer) return;
    if (peer.connectionState === 'connected' && state.phase !== 'active') set({ phase: 'active', startedAt: Date.now() });
    if (peer.connectionState === 'failed') void hangUp('failed');
  };
  set({ local, remote });
  return peer;
}

/** A call ended while connect() was still waiting for the mic/camera: release them, keep the end state. */
function abandon(p: RTCPeerConnection) {
  p.close();
  if (pc === p) pc = null;
  state.local?.getTracks().forEach(t => t.stop());
  set({ local: undefined, remote: undefined });
}
const isMediaError = (e: unknown) => e instanceof DOMException && ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'SecurityError', 'OverconstrainedError'].includes(e.name);
const endPath = (conversationId: string, callId: string) => `/chat/conversations/${conversationId}/calls/${callId}/end`;

function finish(reason: CallEnd) {
  clearTimeout(ringTimer);
  clearTimeout(endTimer);
  const peer = pc;
  pc = null;
  peer?.close();
  state.local?.getTracks().forEach(t => t.stop());
  set({ phase: 'ended', endReason: reason, local: undefined, remote: undefined, offer: undefined });
  endTimer = setTimeout(() => { if (state.phase === 'ended') { state = IDLE; listeners.forEach(l => l()); } }, ENDED_SHOW_MS);
}

/** Calls the peer of a conversation. */
export async function startCall(conversationId: string, peer: CallPeer, media: CallMedia): Promise<void> {
  if (state.phase !== 'idle' && state.phase !== 'ended') return;
  clearTimeout(endTimer);
  set({ ...IDLE, phase: 'outgoing', conversationId, peer, media });
  try {
    const p = await connect(media);
    if (getCallState().phase !== 'outgoing') { abandon(p); return; } // hung up while the browser asked for the mic/camera
    await p.setLocalDescription(await p.createOffer());
    await gathered(p);
    const call = await api<{ id: string }>(`/chat/conversations/${conversationId}/calls`, { body: { media, sdp: p.localDescription?.sdp ?? '' } });
    if (getCallState().phase !== 'outgoing') { void api(endPath(conversationId, call.id), { method: 'POST' }).catch(() => undefined); return; } // cancelled meanwhile
    set({ callId: call.id });
    ringTimer = setTimeout(() => { void hangUp('missed'); }, RING_MS);
  } catch (e) {
    finish(isMediaError(e) ? 'no-media' : 'unavailable');
  }
}

/** Feeds live chat.call.* socket events in. */
export function handleCallEvent(e: ChatSocketEvent) {
  const d = (e.data ?? {}) as { call_id?: string; media?: CallMedia; sdp?: string; status?: string; caller?: CallPeer };
  if (!d.call_id) return;
  if (e.type === 'chat.call.invite') {
    if (state.phase !== 'idle' && state.phase !== 'ended') {
      // already on a call: refuse this one (the caller sees "declined")
      void api(endPath(e.conversation_id, d.call_id), { method: 'POST' }).catch(() => undefined);
      return;
    }
    if (!d.sdp || (d.media !== 'audio' && d.media !== 'video')) return;
    clearTimeout(endTimer);
    set({ ...IDLE, phase: 'incoming', callId: d.call_id, conversationId: e.conversation_id, media: d.media, offer: d.sdp, peer: { id: e.from, name: d.caller?.name || '', avatar_url: d.caller?.avatar_url } });
    ringTimer = setTimeout(() => { if (state.phase === 'incoming' && state.callId === d.call_id) finish('missed'); }, RING_MS);
    return;
  }
  if (d.call_id !== state.callId) return;
  if (e.type === 'chat.call.answer' && pc && d.sdp && state.phase === 'outgoing') {
    clearTimeout(ringTimer);
    set({ phase: 'connecting' });
    pc.setRemoteDescription({ type: 'answer', sdp: d.sdp }).catch(() => { void hangUp('failed'); });
  } else if (e.type === 'chat.call.end') {
    finish(d.status === 'declined' ? 'declined' : d.status === 'missed' ? 'missed' : 'ended');
  }
}

/** Callee: picks up the ringing call. */
export async function acceptCall(): Promise<void> {
  const { callId, conversationId, media, offer } = state;
  if (state.phase !== 'incoming' || !callId || !conversationId || !media || !offer) return;
  clearTimeout(ringTimer);
  set({ phase: 'connecting' });
  try {
    const p = await connect(media);
    if (getCallState().phase !== 'connecting') { abandon(p); return; } // the caller gave up meanwhile
    await p.setRemoteDescription({ type: 'offer', sdp: offer });
    await p.setLocalDescription(await p.createAnswer());
    await gathered(p);
    await api(`/chat/conversations/${conversationId}/calls/${callId}/answer`, { body: { sdp: p.localDescription?.sdp ?? '' } });
  } catch (e) {
    await hangUp(isMediaError(e) ? 'no-media' : 'failed');
  }
}

/** Hangs up, cancels a ringing call or declines an incoming one. */
export async function hangUp(reason: CallEnd = 'ended'): Promise<void> {
  const { callId, conversationId, phase } = state;
  if (phase === 'idle' || phase === 'ended') return;
  finish(phase === 'incoming' && reason === 'ended' ? 'declined' : reason);
  if (callId && conversationId) await api(endPath(conversationId, callId), { method: 'POST' }).catch(() => undefined);
}

export function toggleMute() {
  const muted = !state.muted;
  state.local?.getAudioTracks().forEach(t => { t.enabled = !muted; });
  set({ muted });
}
export function toggleCamera() {
  const cameraOff = !state.cameraOff;
  state.local?.getVideoTracks().forEach(t => { t.enabled = !cameraOff; });
  set({ cameraOff });
}

/** Test hook: back to idle without network calls. */
export function resetCallForTests() {
  clearTimeout(ringTimer); clearTimeout(endTimer);
  pc = null; ice = null; state = IDLE; listeners.forEach(l => l());
}
