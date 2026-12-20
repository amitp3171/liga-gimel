import { randomUUID } from 'node:crypto';

export const REQUEST_ID_HEADER = 'x-request-id';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Reuses an incoming request ID only if it is a single, well-formed UUID, so
 * clients cannot inject arbitrary text into our logs. Otherwise generates one.
 */
export function resolveRequestId(incoming: string | string[] | undefined): string {
  if (typeof incoming === 'string' && UUID_PATTERN.test(incoming)) {
    return incoming.toLowerCase();
  }
  return randomUUID();
}
