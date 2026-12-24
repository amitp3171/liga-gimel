import { createHash, randomBytes } from 'node:crypto';

const REFRESH_TOKEN_BYTES = 32;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** A new opaque refresh token: 256 random bits, URL-safe. */
export function generateRefreshToken(): string {
  return randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
}

/**
 * The value stored in the database. A fast hash is enough here, unlike for
 * passwords: the token is 256 random bits, so it cannot be guessed from its
 * hash, and a leaked table gives no usable tokens.
 */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function refreshTokenExpiresAt(now: Date, ttlDays: number): Date {
  return new Date(now.getTime() + ttlDays * MS_PER_DAY);
}
