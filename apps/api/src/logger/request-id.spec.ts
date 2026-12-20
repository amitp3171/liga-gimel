import { resolveRequestId } from './request-id';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const incoming = '0193f4a2-7b1c-7def-8a90-123456789abc';

describe('resolveRequestId', () => {
  it('reuses a valid incoming UUID', () => {
    expect(resolveRequestId(incoming)).toBe(incoming);
  });

  it('normalizes an uppercase UUID to lowercase', () => {
    expect(resolveRequestId(incoming.toUpperCase())).toBe(incoming);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['not a UUID', 'hello'],
    ['UUID with trailing text', `${incoming}\nfake log line`],
    ['very long', 'a'.repeat(10_000)],
    ['repeated header', [incoming, incoming]],
  ])('generates a new UUID when the header is %s', (_case, header) => {
    const id = resolveRequestId(header);
    expect(id).toMatch(UUID);
    expect(id).not.toBe(header);
  });

  it('generates a different ID each time', () => {
    expect(resolveRequestId(undefined)).not.toBe(resolveRequestId(undefined));
  });
});
