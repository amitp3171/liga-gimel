import { createParamDecorator, type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { AuthenticatedRequest, AuthUser } from './auth-user';

/** The authenticated caller. Only valid on routes that are not @Public(). */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
  // The guard sets this on every non-public route; a missing user means the
  // decorator was used on a public route by mistake.
  if (!request.user) throw new UnauthorizedException();
  return request.user satisfies AuthUser;
});
