import type { UserDto } from '@liga-gimel/shared';
import type { User } from '../generated/prisma/client';

/** The public view of a user. The password hash never leaves the API. */
export function toUserDto(user: User): UserDto {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    locale: user.locale,
    createdAt: user.createdAt.toISOString(),
  };
}
