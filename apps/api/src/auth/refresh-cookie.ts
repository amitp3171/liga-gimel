import type { AppConfig } from '../config/env.schema';

export const REFRESH_COOKIE_NAME = 'lg_refresh';

/** The browser sends the cookie only to the auth routes, never to the rest of the API. */
export const REFRESH_COOKIE_PATH = '/api/auth';

export interface RefreshCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: 'strict';
  path: string;
  expires?: Date;
}

/** The part of the Express response the auth controller needs. */
export interface CookieResponse {
  cookie(name: string, value: string, options: RefreshCookieOptions): unknown;
  clearCookie(name: string, options: RefreshCookieOptions): unknown;
}

/**
 * httpOnly: page scripts cannot read it (XSS). SameSite=Strict: other sites
 * cannot make the browser send it (CSRF). Secure in production (HTTPS only);
 * local development runs on plain http://localhost.
 */
export function refreshCookieOptions(config: AppConfig, expires?: Date): RefreshCookieOptions {
  return {
    httpOnly: true,
    secure: config.NODE_ENV === 'production',
    sameSite: 'strict',
    path: REFRESH_COOKIE_PATH,
    ...(expires && { expires }),
  };
}

export function setRefreshCookie(
  res: CookieResponse,
  config: AppConfig,
  token: string,
  expires: Date,
): void {
  res.cookie(REFRESH_COOKIE_NAME, token, refreshCookieOptions(config, expires));
}

export function clearRefreshCookie(res: CookieResponse, config: AppConfig): void {
  res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions(config));
}

/**
 * Reads one cookie from a Cookie request header. Returns undefined when the
 * header or cookie is missing, or when the value is not valid percent-encoding.
 * (Express does not parse cookies; one route needs one cookie, so no library.)
 */
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() !== name) continue;
    const raw = part.slice(separator + 1).trim();
    const value = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
    try {
      return decodeURIComponent(value);
    } catch {
      return undefined;
    }
  }
  return undefined;
}
