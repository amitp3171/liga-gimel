import { Controller, Get } from '@nestjs/common';
import type { UserDto } from '@liga-gimel/shared';
import type { AuthUser } from '../auth/auth-user';
import { CurrentUser } from '../auth/current-user.decorator';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  getMe(@CurrentUser() user: AuthUser): Promise<UserDto> {
    return this.users.getMe(user.id);
  }
}
