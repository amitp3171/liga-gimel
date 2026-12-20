import request from 'supertest';
import { APP_CONFIG } from '../src/config/config.module';
import { parseEnv } from '../src/config/env.schema';
import { createTestApp, type TestApp } from './create-test-app';

describe('GET /health (integration)', () => {
  describe('when Postgres and Redis are up', () => {
    let app: TestApp;

    beforeAll(async () => {
      app = await createTestApp();
    });

    afterAll(async () => {
      await app.close();
    });

    it('returns 200 with both checks up', async () => {
      const response = await request(app.getHttpServer()).get('/health').expect(200);
      expect(response.body).toEqual({ status: 'ok', checks: { db: 'up', redis: 'up' } });
    });
  });

  describe('when Redis is unreachable', () => {
    let app: TestApp;

    beforeAll(async () => {
      // Port 1 is never a Redis server, so every command fails.
      const config = { ...parseEnv(process.env), REDIS_URL: 'redis://127.0.0.1:1' };
      app = await createTestApp((builder) => builder.overrideProvider(APP_CONFIG).useValue(config));
    });

    afterAll(async () => {
      await app.close();
    });

    it('returns 503 and reports Redis down', async () => {
      const response = await request(app.getHttpServer()).get('/health').expect(503);
      expect(response.body).toEqual({ status: 'error', checks: { db: 'up', redis: 'down' } });
    });
  });
});
