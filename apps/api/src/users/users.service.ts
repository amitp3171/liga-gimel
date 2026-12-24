import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { UserDto } from '@liga-gimel/shared';
import { PrismaService } from '../prisma/prisma.service';
import { toUserDto } from './user.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The caller's own profile. 401 if the account no longer exists: the access
   * token is still validly signed, but it belongs to nobody.
   */
  async getMe(userId: string): Promise<UserDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    return toUserDto(user);
  }
}
