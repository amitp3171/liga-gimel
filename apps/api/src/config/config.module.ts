import { Global, Module } from '@nestjs/common';
import { parseEnv } from './env.schema';

/** Injection token for the validated, read-only {@link AppConfig}. */
export const APP_CONFIG = Symbol('APP_CONFIG');

/**
 * The only place the application reads process.env. The factory runs when the
 * Nest app is created, so a bad environment stops startup with a clear error.
 */
@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: () => parseEnv(process.env) }],
  exports: [APP_CONFIG],
})
export class ConfigModule {}
