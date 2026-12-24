import { extractBearerToken } from './jwt-auth.guard';

describe('extractBearerToken', () => {
  it.each<[string, string | undefined, string | undefined]>([
    ['no header', undefined, undefined],
    ['a bearer token', 'Bearer abc.def.ghi', 'abc.def.ghi'],
    ['trailing whitespace', 'Bearer abc  ', 'abc'],
    ['an empty token', 'Bearer ', undefined],
    ['another scheme', 'Basic dXNlcjpwYXNz', undefined],
    ['a lowercase scheme', 'bearer abc', undefined],
    ['a token without a scheme', 'abc.def.ghi', undefined],
  ])('handles %s', (_case, header, expected) => {
    expect(extractBearerToken(header)).toBe(expected);
  });
});
