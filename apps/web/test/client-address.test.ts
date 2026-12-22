import { describe, expect, it } from 'vitest';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { clientAddress } = require('../client-address') as {
  clientAddress: (xff: string | undefined, socket: string | undefined, hops: number) => string;
};

describe('clientAddress', () => {
  it('ignores a visitor’s header when no proxy is trusted', () => {
    expect(clientAddress('1.2.3.4', '10.0.0.9', 0)).toBe('10.0.0.9');
  });
  it('takes the entry our own proxy appended, not the forged ones before it', () => {
    expect(clientAddress('6.6.6.6, 203.0.113.7', '10.0.0.9', 1)).toBe('203.0.113.7');
    expect(clientAddress('6.6.6.6, 203.0.113.7, 10.1.1.1', '10.0.0.9', 2)).toBe('203.0.113.7');
  });
  it('falls back to the socket if the header is shorter than expected', () => {
    expect(clientAddress(undefined, '10.0.0.9', 1)).toBe('10.0.0.9');
    expect(clientAddress('1.1.1.1', '10.0.0.9', 2)).toBe('10.0.0.9');
  });
});
