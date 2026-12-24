import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { accessTokenPayloadSchema, type AuthenticatedRequest } from './auth-user';
import { IS_PUBLIC_KEY } from './public.decorator';

const BEARER_PREFIX = 'Bearer ';

/**
 * Registered globally (APP_GUARD), so every route requires a valid access token
 * unless it is marked @Public(). A route added later is protected by default.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic === true) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = extractBearerToken(request.headers.authorization);
    if (!token) throw new UnauthorizedException();

    let claims: unknown;
    try {
      // Algorithm (HS256 only), signature and expiry are checked by JwtModule's verifyOptions.
      claims = await this.jwt.verifyAsync<object>(token);
    } catch {
      throw new UnauthorizedException();
    }
    const payload = accessTokenPayloadSchema.safeParse(claims);
    if (!payload.success) throw new UnauthorizedException();

    request.user = { id: payload.data.sub };
    return true;
  }
}

export function extractBearerToken(header: string | undefined): string | undefined {
  if (!header?.startsWith(BEARER_PREFIX)) return undefined;
  const token = header.slice(BEARER_PREFIX.length).trim();
  return token === '' ? undefined : token;
}
