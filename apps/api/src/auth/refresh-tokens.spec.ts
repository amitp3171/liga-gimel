import { generateRefreshToken, hashRefreshToken, refreshTokenExpiresAt } from './refresh-tokens';

describe('generateRefreshToken', () => {
  it('returns 256 random bits as URL-safe base64', () => {
    const token = generateRefreshToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('never repeats', () => {
    const tokens = new Set(Array.from({ length: 100 }, generateRefreshToken));
    expect(tokens.size).toBe(100);
  });
});

describe('hashRefreshToken', () => {
  it('is a deterministic SHA-256 hex digest that does not contain the token', () => {
    const token = generateRefreshToken();
    const digest = hashRefreshToken(token);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRefreshToken(token)).toBe(digest);
    expect(digest).not.toContain(token);
  });

  it('differs for different tokens', () => {
    expect(hashRefreshToken('a')).not.toBe(hashRefreshToken('b'));
  });
});

describe('refreshTokenExpiresAt', () => {
  it('adds whole days in UTC, ignoring local daylight-saving changes', () => {
    // 2027-03-26 is the night Israel moves its clocks forward.
    const now = new Date('2027-03-25T22:30:00Z');
    expect(refreshTokenExpiresAt(now, 30).toISOString()).toBe('2027-04-24T22:30:00.000Z');
  });
});
