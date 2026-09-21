'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';

export interface TallyUpdateEvent {
  type: 'TALLY_UPDATED';
  position: string;
  timestamp: string;
}

export interface UseTallyStreamOptions {
  enabled?: boolean;
  onUpdate?: (event: TallyUpdateEvent) => void;
}

export interface UseTallyStreamResult {
  isConnected: boolean;
  lastEvent: TallyUpdateEvent | null;
  error: Event | null;
  reconnect: () => void;
}

export function useTallyStream(options: UseTallyStreamOptions = {}): UseTallyStreamResult {
  const { enabled = true, onUpdate } = options;
  const queryClient = useQueryClient();

  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [lastEvent, setLastEvent] = useState<TallyUpdateEvent | null>(null);
  const [error, setError] = useState<Event | null>(null);

  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const connect = useCallback(() => {
    if (typeof window === 'undefined' || !enabled) {
      return;
    }

    // Clean up existing instance before creating a new one
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }

    const baseUrl = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');
    const streamUrl = `${baseUrl}/api/tallies/stream`;

    try {
      const es = new EventSource(streamUrl);
      eventSourceRef.current = es;

      es.onopen = () => {
        setIsConnected(true);
        setError(null);
      };

      es.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as TallyUpdateEvent;
          setLastEvent(payload);

          // Invalidate tallies queries in TanStack Query cache
          queryClient.invalidateQueries({ queryKey: ['tallies'] });
          if (payload.position) {
            queryClient.invalidateQueries({ queryKey: ['tallies', payload.position] });
            queryClient.invalidateQueries({ queryKey: ['admin-tallies', payload.position] });
          }
          queryClient.invalidateQueries({ queryKey: ['admin-tallies'] });

          if (onUpdate) {
            onUpdate(payload);
          }
        } catch {
          // If message is a raw ping or not JSON, invalidate tallies broadly
          queryClient.invalidateQueries({ queryKey: ['tallies'] });
          queryClient.invalidateQueries({ queryKey: ['admin-tallies'] });
        }
      };

      es.onerror = (err) => {
        setIsConnected(false);
        setError(err);
        es.close();

        // Auto-reconnect after 5 seconds if still enabled
        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
        }
        reconnectTimeoutRef.current = setTimeout(() => {
          if (enabled) {
            connect();
          }
        }, 5000);
      };
    } catch (e: any) {
      setIsConnected(false);
      setError(e);
    }
  }, [enabled, onUpdate, queryClient]);

  useEffect(() => {
    if (enabled) {
      connect();
    } else {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      setIsConnected(false);
    }

    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };
  }, [enabled, connect]);

  const reconnect = useCallback(() => {
    connect();
  }, [connect]);

  return {
    isConnected,
    lastEvent,
    error,
    reconnect,
  };
}
