import request from 'supertest';
import { createTestApp, type TestApp } from './create-test-app';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('App (integration)', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api returns the API name and supported locales', async () => {
    const response = await request(app.getHttpServer()).get('/api').expect(200);
    expect(response.body).toEqual({ name: 'liga-gimel-api', locales: ['he', 'en'] });
  });

  it('adds a generated request ID to every response', async () => {
    const response = await request(app.getHttpServer()).get('/api');
    expect(response.headers['x-request-id']).toMatch(UUID);
  });

  it('reuses a valid incoming request ID', async () => {
    const id = '0193f4a2-7b1c-7def-8a90-123456789abc';
    const response = await request(app.getHttpServer()).get('/api').set('x-request-id', id);
    expect(response.headers['x-request-id']).toBe(id);
  });

  it('replaces an invalid incoming request ID', async () => {
    const response = await request(app.getHttpServer())
      .get('/api')
      .set('x-request-id', 'not-a-uuid');
    expect(response.headers['x-request-id']).toMatch(UUID);
  });

  it('shapes unknown routes as a 404 error with the request ID', async () => {
    const response = await request(app.getHttpServer()).get('/api/no-such-route').expect(404);
    expect(response.body).toEqual({
      statusCode: 404,
      error: 'Not Found',
      message: 'Cannot GET /api/no-such-route',
      requestId: response.headers['x-request-id'],
    });
  });
});
