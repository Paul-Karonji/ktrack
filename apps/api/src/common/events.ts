import { Injectable, MessageEvent, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import type { TallyEvent } from '@votewatch/shared';
import { Observable, Subject, interval, map, merge, take, takeUntil, timer } from 'rxjs';

const HEARTBEAT_MS = 25_000;
const MAX_STREAMS = 5000;
const MAX_PER_ADDRESS = 30;
/** Browsers reconnect by themselves, so idle connections cannot pile up. */
const MAX_AGE_MS = 10 * 60_000;

@Injectable()
export class Events implements OnModuleDestroy {
  private readonly updates = new Subject<MessageEvent>();
  private open = 0;
  private readonly perAddress = new Map<string, number>();
  private readonly closing = new Subject<void>();
  private readonly listeners: (() => void)[] = [];

  onUpdate(listener: () => void): void {
    this.listeners.push(listener);
  }

  get openStreams(): number {
    return this.open;
  }

  tallyUpdated(contestId: string | null): void {
    const data: TallyEvent = { type: 'TALLY_UPDATED', contestId };
    this.listeners.forEach((listener) => listener());
    // No event name: browsers deliver it to EventSource.onmessage.
    this.updates.next({ data });
  }

  /** `address` is null when the client's real address is unknown. */
  stream(address: string | null): Observable<MessageEvent> {
    const mine = address ? (this.perAddress.get(address) ?? 0) : 0;
    if (this.open >= MAX_STREAMS || mine >= MAX_PER_ADDRESS) {
      throw new ServiceUnavailableException('Too many live connections');
    }
    return new Observable<MessageEvent>((subscriber) => {
      this.open += 1;
      if (address) this.perAddress.set(address, (this.perAddress.get(address) ?? 0) + 1);
      const ping = interval(HEARTBEAT_MS).pipe(map((): MessageEvent => ({ data: { type: 'PING' } })));
      const inner = merge(this.updates, ping)
        .pipe(takeUntil(merge(this.closing, timer(MAX_AGE_MS)).pipe(take(1))))
        .subscribe(subscriber);
      subscriber.next({ data: { type: 'PING' } });
      return () => {
        this.open -= 1;
        if (address) {
          const left = (this.perAddress.get(address) ?? 1) - 1;
          if (left > 0) this.perAddress.set(address, left);
          else this.perAddress.delete(address);
        }
        inner.unsubscribe();
      };
    });
  }

  onModuleDestroy() {
    this.closing.next();
    this.updates.complete();
  }
}
