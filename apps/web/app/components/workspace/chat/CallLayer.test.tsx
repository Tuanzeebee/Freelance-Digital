import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import CallLayer from './CallLayer';
import CallMessage, { callDuration } from './CallMessage';
import { getCallState, resetCallForTests } from '@/lib/call';

vi.mock('@/lib/api', () => ({ api: vi.fn().mockResolvedValue({}) }));
afterEach(() => { cleanup(); resetCallForTests(); vi.clearAllMocks(); });

const invite = (media: 'audio' | 'video') => act(() => {
  window.dispatchEvent(new CustomEvent('prova:chat-event', { detail: { type: 'chat.call.invite', conversation_id: 'conv', from: 'peer', data: { call_id: 'c1', media, sdp: 'v=0', caller: { name: 'Minh Anh' } } } }));
});

describe('CallLayer', () => {
  it('shows nothing until a call rings, then the caller and answer/decline', () => {
    render(<CallLayer lang="VN" />);
    expect(screen.queryByRole('dialog')).toBeNull();
    invite('video');
    expect(screen.getByText('Minh Anh')).toBeTruthy();
    expect(screen.getByText('Cuộc gọi video đến')).toBeTruthy();
    expect(screen.getByLabelText('Trả lời')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Từ chối'));
    expect(getCallState().endReason).toBe('declined');
    expect(screen.getByText('Cuộc gọi bị từ chối')).toBeTruthy();
  });

  it('ignores socket events that are not calls', () => {
    render(<CallLayer lang="EN" />);
    act(() => { window.dispatchEvent(new CustomEvent('prova:chat-event', { detail: { type: 'chat.typing', conversation_id: 'conv', from: 'peer' } })); });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('CallMessage', () => {
  const base = { id: 'k', conversation_id: 'conv', caller_id: 'me', callee_id: 'peer', created_at: '2026-11-04T08:00:00Z' };
  it('describes each outcome from the viewer side', () => {
    const { rerender } = render(<CallMessage lang="VN" account="me" call={{ ...base, media: 'video', status: 'ended', duration_seconds: 192 }} />);
    expect(screen.getByText('Cuộc gọi video · 3 phút 12 giây')).toBeTruthy();
    rerender(<CallMessage lang="VN" account="peer" call={{ ...base, media: 'audio', status: 'missed', duration_seconds: 0 }} />);
    expect(screen.getByText('Cuộc gọi nhỡ · cuộc gọi thoại')).toBeTruthy();
    rerender(<CallMessage lang="VN" account="me" call={{ ...base, media: 'audio', status: 'missed', duration_seconds: 0 }} />);
    expect(screen.getByText('Cuộc gọi thoại · không có người trả lời')).toBeTruthy();
    rerender(<CallMessage lang="EN" account="peer" call={{ ...base, media: 'audio', status: 'declined', duration_seconds: 0 }} />);
    expect(screen.getByText('You declined · voice call')).toBeTruthy();
    expect(callDuration('EN', 45)).toBe('45s');
  });
});
