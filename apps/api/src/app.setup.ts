import type { INestApplication } from '@nestjs/common';

/** Everything except the health check lives under /api (Vite and Caddy proxy /api to this app). */
export const API_PREFIX = 'api';

/**
 * App-level settings shared by main.ts and the integration tests, so the tests
 * exercise the same routes the real server exposes.
 */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix(API_PREFIX, { exclude: ['health'] });
}
