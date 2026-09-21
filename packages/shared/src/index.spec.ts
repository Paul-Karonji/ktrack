import { describe, it, expect } from 'vitest';
import { VOTEWATCH_VERSION } from './index';

describe('Shared Package Scaffold', () => {
  it('should export VOTEWATCH_VERSION', () => {
    expect(VOTEWATCH_VERSION).toBe('0.1.0');
  });
});
