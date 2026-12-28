import { describe, expect, it } from 'vitest';
import { isSignatureValid, sign } from './signature';

const now = 1_800_000_000_000;

describe('webhook signature', () => {
  const header = sign('{"a":1}', 'secret', now);
  it('accepts what we signed', () => expect(isSignatureValid(header, '{"a":1}', 'secret', now)).toBe(true));
  it('refuses a changed body', () => expect(isSignatureValid(header, '{"a":2}', 'secret', now)).toBe(false));
  it('refuses another secret', () => expect(isSignatureValid(header, '{"a":1}', 'other', now)).toBe(false));
  it('refuses an old call', () => expect(isSignatureValid(header, '{"a":1}', 'secret', now + 301_000)).toBe(false));
  it.each([undefined, '', 't=1,v1=zz', 'v1=abc'])('refuses a malformed header: %s', (bad) =>
    expect(isSignatureValid(bad, '{"a":1}', 'secret', now)).toBe(false));
});
