import type { IncomingMessage } from 'node:http';
import { z } from 'zod';

/** The only claim the API reads from an access token. */
export const accessTokenPayloadSchema = z.object({ sub: z.uuid() });
export type AccessTokenPayload = z.infer<typeof accessTokenPayloadSchema>;

/** The caller, as established by {@link JwtAuthGuard}. */
export interface AuthUser {
  id: string;
}

export type AuthenticatedRequest = IncomingMessage & { user?: AuthUser };
