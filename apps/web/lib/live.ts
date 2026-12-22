'use client';

import { useEffect, useRef, useState } from 'react';
import type { TallyEvent } from '@votewatch/shared';

const BURST_MS = 500;
const MAX_WAIT_MS = 30_000;

/**
 * One stream per mounted page. The callback is held in a ref, so re-renders
 * never reconnect. Bursts of events cause one refresh, and a reconnect causes
 * one too, because events may have been missed.
 */
export function useLiveUpdates(onChange: () => void): { connected: boolean } {
  const callback = useRef(onChange);
  callback.current = onChange;
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let burst: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let opened = false;
    let stopped = false;

    const refresh = () => {
      burst ??= setTimeout(() => {
        burst = undefined;
        callback.current();
      }, BURST_MS);
    };
    const connect = () => {
      source = new EventSource('/api/tallies/stream');
      source.onopen = () => {
        attempts = 0;
        setConnected(true);
        if (opened) refresh();
        opened = true;
      };
      source.onmessage = (message) => {
        const event = JSON.parse(message.data) as TallyEvent | { type: 'PING' };
        if (event.type === 'TALLY_UPDATED') refresh();
      };
      source.onerror = () => {
        source?.close();
        setConnected(false);
        if (stopped) return;
        clearTimeout(retry);
        retry = setTimeout(connect, Math.min(MAX_WAIT_MS, 1000 * 2 ** attempts++));
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearTimeout(burst);
      source?.close();
    };
  }, []);

  return { connected };
}
