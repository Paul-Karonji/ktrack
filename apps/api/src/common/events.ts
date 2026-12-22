import { Injectable, MessageEvent, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import type { TallyEvent } from '@votewatch/shared';
import { Observable, Subject, interval, map, merge } from 'rxjs';

const HEARTBEAT_MS = 25_000;
const MAX_STREAMS = 1000;

@Injectable()
export class Events implements OnModuleDestroy {
  private readonly updates = new Subject<MessageEvent>();
  private open = 0;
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

  stream(): Observable<MessageEvent> {
    if (this.open >= MAX_STREAMS) throw new ServiceUnavailableException('Too many live connections');
    return new Observable<MessageEvent>((subscriber) => {
      this.open += 1;
      const ping = interval(HEARTBEAT_MS).pipe(map((): MessageEvent => ({ data: { type: 'PING' } })));
      const inner = merge(this.updates, ping).subscribe(subscriber);
      subscriber.next({ data: { type: 'PING' } });
      return () => {
        this.open -= 1;
        inner.unsubscribe();
      };
    });
  }

  onModuleDestroy() {
    this.updates.complete();
  }
}
