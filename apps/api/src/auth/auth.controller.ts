import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Req, Res } from '@nestjs/common';
import {
  type AuthResponse,
  type LoginData,
  loginSchema,
  type RefreshResponse,
  type RegisterData,
  registerSchema,
} from '@liga-gimel/shared';
import type { IncomingMessage } from 'node:http';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { AuthService } from './auth.service';
import { Public } from './public.decorator';
import {
  clearRefreshCookie,
  type CookieResponse,
  readCookie,
  REFRESH_COOKIE_NAME,
  setRefreshCookie,
} from './refresh-cookie';

@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterData,
    @Res({ passthrough: true }) res: CookieResponse,
  ): Promise<AuthResponse> {
    const session = await this.auth.register(body);
    setRefreshCookie(res, this.config, session.refreshToken, session.refreshExpiresAt);
    return { accessToken: session.accessToken, user: session.user };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginData,
    @Res({ passthrough: true }) res: CookieResponse,
  ): Promise<AuthResponse> {
    const session = await this.auth.login(body);
    setRefreshCookie(res, this.config, session.refreshToken, session.refreshExpiresAt);
    return { accessToken: session.accessToken, user: session.user };
  }

  /** On failure the cookie is cleared too, so the browser stops sending a dead token. */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: CookieResponse,
  ): Promise<RefreshResponse> {
    try {
      const tokens = await this.auth.refresh(readCookie(req.headers.cookie, REFRESH_COOKIE_NAME));
      setRefreshCookie(res, this.config, tokens.refreshToken, tokens.refreshExpiresAt);
      return { accessToken: tokens.accessToken };
    } catch (error) {
      clearRefreshCookie(res, this.config);
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: CookieResponse,
  ): Promise<void> {
    await this.auth.logout(readCookie(req.headers.cookie, REFRESH_COOKIE_NAME));
    clearRefreshCookie(res, this.config);
  }
}
