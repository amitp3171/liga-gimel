import { parseEnv } from '../config/env.schema';
import {
  clearRefreshCookie,
  type CookieResponse,
  readCookie,
  REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_PATH,
  refreshCookieOptions,
  setRefreshCookie,
} from './refresh-cookie';

const baseEnv = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  JWT_ACCESS_SECRET: 'x'.repeat(32),
};

describe('readCookie', () => {
  it.each<[string, string | undefined, string | undefined]>([
    ['no header', undefined, undefined],
    ['empty header', '', undefined],
    ['the only cookie', 'lg_refresh=abc', 'abc'],
    ['among other cookies', 'theme=dark; lg_refresh=abc; lang=he', 'abc'],
    ['without spaces after semicolons', 'theme=dark;lg_refresh=abc', 'abc'],
    ['a value containing "="', 'lg_refresh=a=b==', 'a=b=='],
    ['a percent-encoded value', 'lg_refresh=a%2Fb', 'a/b'],
    ['a quoted value', 'lg_refresh="abc"', 'abc'],
    ['a cookie whose name only ends the same', 'old_lg_refresh=nope', undefined],
    ['a part without "="', 'garbage; lg_refresh=abc', 'abc'],
    ['invalid percent-encoding', 'lg_refresh=%E0%A4%A', undefined],
    ['the first of duplicates', 'lg_refresh=first; lg_refresh=second', 'first'],
  ])('handles %s', (_case, header, expected) => {
    expect(readCookie(header, REFRESH_COOKIE_NAME)).toBe(expected);
  });
});

describe('refreshCookieOptions', () => {
  it('is httpOnly, SameSite=Strict and scoped to the auth routes', () => {
    const expires = new Date('2027-01-01T00:00:00Z');
    expect(refreshCookieOptions(parseEnv(baseEnv), expires)).toEqual({
      httpOnly: true,
      secure: false,
      sameSite: 'strict',
      path: REFRESH_COOKIE_PATH,
      expires,
    });
  });

  it('is Secure only in production', () => {
    expect(refreshCookieOptions(parseEnv({ ...baseEnv, NODE_ENV: 'production' })).secure).toBe(
      true,
    );
    expect(refreshCookieOptions(parseEnv({ ...baseEnv, NODE_ENV: 'test' })).secure).toBe(false);
  });

  it('sets and clears the cookie with the same path, so the browser replaces it', () => {
    const config = parseEnv(baseEnv);
    const res = { cookie: jest.fn(), clearCookie: jest.fn() } satisfies CookieResponse;
    const expires = new Date('2027-01-01T00:00:00Z');

    setRefreshCookie(res, config, 'token-value', expires);
    clearRefreshCookie(res, config);

    expect(res.cookie).toHaveBeenCalledWith(
      REFRESH_COOKIE_NAME,
      'token-value',
      expect.objectContaining({ path: REFRESH_COOKIE_PATH, expires }),
    );
    expect(res.clearCookie).toHaveBeenCalledWith(
      REFRESH_COOKIE_NAME,
      expect.objectContaining({ path: REFRESH_COOKIE_PATH }),
    );
  });
});
