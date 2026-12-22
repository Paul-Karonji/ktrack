import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLiveUpdates } from '@/lib/live';

class FakeSource {
  static all: FakeSource[] = [];
  onopen?: () => void;
  onmessage?: (m: { data: string }) => void;
  onerror?: () => void;
  closed = false;
  constructor() {
    FakeSource.all.push(this);
  }
  close() {
    this.closed = true;
  }
  update() {
    this.onmessage?.({ data: '{"type":"TALLY_UPDATED","contestId":"c"}' });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeSource.all = [];
  vi.stubGlobal('EventSource', FakeSource);
});
afterEach(() => vi.useRealTimers());

describe('useLiveUpdates', () => {
  it('keeps one connection across re-renders and calls the latest callback once per burst', () => {
    const first = vi.fn();
    const second = vi.fn();
    const hook = renderHook(({ cb }) => useLiveUpdates(cb), { initialProps: { cb: first } });
    hook.rerender({ cb: second });
    expect(FakeSource.all).toHaveLength(1);
    act(() => {
      for (let i = 0; i < 20; i++) FakeSource.all[0].update();
      vi.advanceTimersByTime(600);
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
    hook.unmount();
  });

  it('reconnects with a delay and refreshes, since events may have been missed', () => {
    const callback = vi.fn();
    const hook = renderHook(() => useLiveUpdates(callback));
    act(() => FakeSource.all[0].onopen!());
    act(() => FakeSource.all[0].onerror!());
    expect(hook.result.current.connected).toBe(false);
    act(() => void vi.advanceTimersByTime(1100));
    act(() => FakeSource.all[1].onopen!());
    act(() => void vi.advanceTimersByTime(600));
    expect(callback).toHaveBeenCalledOnce();
    hook.unmount();
  });

  it('leaves no connection or timer behind', () => {
    const hook = renderHook(() => useLiveUpdates(vi.fn()));
    act(() => FakeSource.all[0].onerror!());
    hook.unmount();
    act(() => void vi.advanceTimersByTime(60_000));
    expect(FakeSource.all).toHaveLength(1);
    expect(FakeSource.all[0].closed).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
