import { Injectable } from '@nestjs/common';

export const MAX_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;
const MAX_KEYS = 10_000;

/**
 * Failed attempts per username and address. Unknown usernames are treated like
 * real ones, and guessing from one address cannot lock out another.
 */
@Injectable()
export class LoginGate {
  private readonly attempts = new Map<string, { count: number; until: number }>();

  /** Counts the attempt before the password is checked. False means locked. */
  enter(username: string, address: string): boolean {
    const key = `${username}|${address}`;
    const now = Date.now();
    let entry = this.attempts.get(key);
    if (!entry || entry.until <= now) {
      if (this.attempts.size >= MAX_KEYS) this.attempts.delete(this.attempts.keys().next().value!);
      entry = { count: 0, until: now + LOCK_MINUTES * 60_000 };
      this.attempts.set(key, entry);
    }
    entry.count += 1;
    return entry.count <= MAX_ATTEMPTS;
  }

  isExhausted(username: string, address: string): boolean {
    return (this.attempts.get(`${username}|${address}`)?.count ?? 0) >= MAX_ATTEMPTS;
  }

  clear(username: string): void {
    for (const key of this.attempts.keys()) if (key.startsWith(`${username}|`)) this.attempts.delete(key);
  }
}
