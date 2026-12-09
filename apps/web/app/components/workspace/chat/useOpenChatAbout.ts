'use client';
import { useCallback, useState } from 'react';
import { ApiError } from '@/lib/api';
import { encodeContext, openConversation, openConversationAbout } from '@/lib/chat';
import type { ChatContextRef } from '@/lib/chat';
import { requestOpen } from '@/lib/nav';

/**
 * Opens (or reuses) the chat about one asset/order/job/contract and switches the dashboard to it
 * with that context preselected. `fallbackPeer` still opens a plain chat when the context is not
 * shareable (e.g. an asset that is no longer listed), so the button never dead-ends.
 */
export function useOpenChatAbout() {
  const [opening, setOpening] = useState(false);
  const [failed, setFailed] = useState(false);
  // 404 without a fallback: the topic is not shared, e.g. an anonymous job whose client must write first
  const [hidden, setHidden] = useState(false);
  const open = useCallback(async (context: ChatContextRef, opts: { peer?: string; fallbackPeer?: string } = {}) => {
    setOpening(true); setFailed(false); setHidden(false);
    try {
      try {
        const r = await openConversationAbout(context, opts.peer);
        // No context back: a public job asked about before applying opens a plain chat.
        requestOpen({ tab: 'messages', conversationId: r.id, ...(r.context && { chatContext: encodeContext(context) }) });
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 404) || !opts.fallbackPeer) throw e;
        const r = await openConversation(opts.fallbackPeer);
        requestOpen({ tab: 'messages', conversationId: r.id });
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 404 && !opts.fallbackPeer) setHidden(true);
      setFailed(true);
    } finally {
      setOpening(false);
    }
  }, []);
  return { open, opening, failed, hidden };
}
