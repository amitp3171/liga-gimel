import { Controller, Get } from '@nestjs/common';
import { SUPPORTED_LOCALES, type Locale } from '@liga-gimel/shared';
import { Public } from './auth/public.decorator';

export interface AppInfoDto {
  name: string;
  locales: readonly Locale[];
}

@Public()
@Controller()
export class AppController {
  @Get()
  getInfo(): AppInfoDto {
    return { name: 'liga-gimel-api', locales: SUPPORTED_LOCALES };
  }
}
