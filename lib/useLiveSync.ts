'use client';

import { useEffect, useRef } from 'react';

const SYNC_CHANNEL_NAME = 'balaji-erp-sync';
const SYNC_EVENT_NAME = 'erp:sync';

export function notifyDataChanged(topic = 'all') {
  if (typeof window === 'undefined') return;

  window.dispatchEvent(new CustomEvent(SYNC_EVENT_NAME, { detail: topic }));

  if ('BroadcastChannel' in window) {
    try {
      const channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channel.postMessage({ topic, ts: Date.now() });
      channel.close();
    } catch {}
  }
}

export function useLiveSync(
  onRefresh: (silent: boolean) => void,
  intervalMs = 8000
) {
  const callbackRef = useRef(onRefresh);
  const lastRunRef = useRef(0);

  useEffect(() => {
    callbackRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    const triggerRefresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      const now = Date.now();
      if (now - lastRunRef.current < 800) {
        return;
      }
      lastRunRef.current = now;
      callbackRef.current(true);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerRefresh();
      }
    };

    window.addEventListener('focus', triggerRefresh);
    window.addEventListener('online', triggerRefresh);
    window.addEventListener(SYNC_EVENT_NAME, triggerRefresh);
    document.addEventListener('visibilitychange', handleVisibility);

    let channel: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      try {
        channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
        channel.onmessage = triggerRefresh;
      } catch {}
    }

    const timer = intervalMs > 0 ? window.setInterval(triggerRefresh, intervalMs) : null;

    return () => {
      window.removeEventListener('focus', triggerRefresh);
      window.removeEventListener('online', triggerRefresh);
      window.removeEventListener(SYNC_EVENT_NAME, triggerRefresh);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (channel) {
        try {
          channel.close();
        } catch {}
      }
      if (timer !== null) {
        window.clearInterval(timer);
      }
    };
  }, [intervalMs]);
}
