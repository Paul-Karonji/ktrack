import { describe, expect, it } from 'vitest';
import { GroupSubmission, evaluate, tallyGroup } from '../../src/rules';

const sub = (id: string, votes: number, extra: Partial<GroupSubmission> = {}): GroupSubmission => ({
  id,
  observerId: `o-${id}`,
  status: 'VALID',
  reviewed: false,
  entries: [{ candidateId: 'c', votes }],
  ...extra,
});

describe('rules', () => {
  it('ignores rejected, suspicious and replaced reports', () => {
    const subs = [sub('1', 10), sub('2', 99, { status: 'INVALID' }), sub('3', 98, { status: 'SUSPICIOUS' }), sub('4', 97, { status: 'SUPERSEDED' })];
    expect(evaluate(subs)).toEqual({ changes: [], conflicting: [] });
    expect(tallyGroup(subs)).toMatchObject({ confidence: 'UNCONFIRMED', entries: [{ votes: 10 }] });
  });

  it('does not count the same observer twice as confirmation', () => {
    expect(tallyGroup([sub('1', 10, { observerId: 'a' }), sub('2', 10, { observerId: 'a' })])!.confidence).toBe('UNCONFIRMED');
  });

  it('returns nothing for a group with no active report', () => {
    expect(tallyGroup([sub('1', 10, { status: 'INVALID' })])).toBeNull();
  });
});
