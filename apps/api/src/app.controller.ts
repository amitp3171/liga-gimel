import { Controller, Get } from '@nestjs/common';
import { SUPPORTED_LOCALES, type Locale } from '@liga-gimel/shared';

export interface AppInfoDto {
  name: string;
  locales: readonly Locale[];
}

@Controller()
export class AppController {
  @Get()
  getInfo(): AppInfoDto {
    return { name: 'liga-gimel-api', locales: SUPPORTED_LOCALES };
  }
}
