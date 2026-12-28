import { describe, expect, it } from 'vitest';
import { checkForm, readFormCode } from '../../src/form-code';
import { formPhoto } from '../form-photo';

// The code on a real Form 35A from the July 2026 Ol Kalou by-election.
const REAL = '01809104530010235';

describe('form QR code', () => {
  it.each([
    ['upright', {}],
    ['sideways', { turn: 90 }],
    ['upside down', { turn: 180 }],
    ['tilted', { turn: 12 }],
    ['slightly blurred', { blur: 1.2 }],
  ])('is read from a photo that is %s', async (_, options) => {
    expect(await readFormCode(await formPhoto([REAL], options))).toBe(REAL);
  });

  it('ignores other QR codes, and refuses to choose between two forms', async () => {
    expect(await readFormCode(await formPhoto([]))).toBeNull();
    expect(await readFormCode(await formPhoto(['https://example.com', '018091045300102']))).toBeNull();
    expect(await readFormCode(await formPhoto(['https://example.com', REAL]))).toBe(REAL);
    expect(await readFormCode(await formPhoto([REAL, '01809104530010135']))).toBeNull();
    expect(await readFormCode(Buffer.from('not a picture'))).toBeNull();
  });

  it('is compared with the station', () => {
    expect(checkForm(REAL, '018091045300102')).toBe('MATCH');
    expect(checkForm(REAL, '018091045300101')).toBe('DIFFERENT');
    expect(checkForm(null, '018091045300101')).toBe('UNREAD');
    expect(checkForm(REAL, null)).toBeNull();
  });
});
