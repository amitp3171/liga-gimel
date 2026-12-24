import { JwtService } from '@nestjs/jwt';
import { authResponseSchema, refreshResponseSchema, userDtoSchema } from '@liga-gimel/shared';
import request from 'supertest';
import { REFRESH_COOKIE_NAME } from '../src/auth/refresh-cookie';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, type TestApp } from './create-test-app';

const registration = {
  email: 'Dana@Example.com',
  password: 'correct horse battery',
  displayName: 'Dana',
};

/** The refresh token from a response's Set-Cookie header, if it set one with a value. */
function refreshCookieValue(response: request.Response): string | undefined {
  const header: unknown = response.headers['set-cookie'];
  const cookies = Array.isArray(header) ? header.filter((c) => typeof c === 'string') : [];
  const cookie = cookies.find((c) => c.startsWith(`${REFRESH_COOKIE_NAME}=`));
  const value = cookie?.split(';')[0]?.slice(REFRESH_COOKIE_NAME.length + 1);
  return value === '' ? undefined : value;
}

function setCookieHeader(response: request.Response): string {
  const header: unknown = response.headers['set-cookie'];
  return Array.isArray(header) ? header.join('\n') : '';
}

describe('auth (integration)', () => {
  let app: TestApp;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await prisma.$executeRaw`TRUNCATE "User" CASCADE`;
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  async function register(): Promise<{
    accessToken: string;
    refreshToken: string;
    userId: string;
  }> {
    const response = await http().post('/api/auth/register').send(registration).expect(201);
    const body = authResponseSchema.parse(response.body);
    const refreshToken = refreshCookieValue(response);
    if (!refreshToken) throw new Error('register did not set the refresh cookie');
    return { accessToken: body.accessToken, refreshToken, userId: body.user.id };
  }

  const refreshWith = (token: string) =>
    http().post('/api/auth/refresh').set('Cookie', `${REFRESH_COOKIE_NAME}=${token}`);

  describe('POST /api/auth/register', () => {
    it('creates the user, returns an access token and sets the refresh cookie', async () => {
      const response = await http().post('/api/auth/register').send(registration).expect(201);

      const body = authResponseSchema.parse(response.body);
      expect(body.user).toMatchObject({
        email: 'dana@example.com',
        displayName: 'Dana',
        locale: 'he',
      });
      expect(response.body).not.toHaveProperty('user.passwordHash');

      const cookie = setCookieHeader(response);
      expect(cookie).toMatch(new RegExp(`^${REFRESH_COOKIE_NAME}=[A-Za-z0-9_-]{43};`));
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Strict');
      expect(cookie).toContain('Path=/api/auth');
      expect(cookie).not.toContain('Secure'); // only in production
    });

    it('rejects an email that differs only in case with 409', async () => {
      await register();
      const response = await http()
        .post('/api/auth/register')
        .send({ ...registration, email: 'dana@example.COM' })
        .expect(409);
      expect(response.body).toMatchObject({ message: 'Email is already registered' });
    });

    it('rejects invalid input with 400, naming fields but not echoing values', async () => {
      const response = await http()
        .post('/api/auth/register')
        .send({ email: 'nope', password: 'short1', displayName: 'D' })
        .expect(400);
      const messages = (response.body as { message: string[] }).message;
      expect(messages.map((m) => m.split(':')[0])).toEqual(['email', 'password', 'displayName']);
      expect(JSON.stringify(response.body)).not.toContain('short1');
    });
  });

  describe('POST /api/auth/login', () => {
    it('logs in with the right password, whatever the email case', async () => {
      await register();
      const response = await http()
        .post('/api/auth/login')
        .send({ email: ' DANA@example.com ', password: registration.password })
        .expect(200);
      expect(authResponseSchema.parse(response.body).user.email).toBe('dana@example.com');
      expect(refreshCookieValue(response)).toBeDefined();
    });

    it('gives the same 401 body for a wrong password and an unknown email', async () => {
      await register();
      const wrongPassword = await http()
        .post('/api/auth/login')
        .send({ email: registration.email, password: 'wrong password' })
        .expect(401);
      const unknownEmail = await http()
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: registration.password })
        .expect(401);

      const withoutRequestId = (body: unknown) => ({ ...(body as object), requestId: undefined });
      expect(withoutRequestId(wrongPassword.body)).toEqual(withoutRequestId(unknownEmail.body));
      expect(wrongPassword.body).toMatchObject({ message: 'Invalid email or password' });
    });
  });

  describe('GET /api/users/me', () => {
    it('returns the caller for a valid access token', async () => {
      const { accessToken, userId } = await register();
      const response = await http()
        .get('/api/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
      expect(userDtoSchema.parse(response.body).id).toBe(userId);
      expect(response.body).not.toHaveProperty('passwordHash');
    });

    it('returns 401 when the account no longer exists', async () => {
      const { accessToken, userId } = await register();
      await prisma.user.delete({ where: { id: userId } });
      await http().get('/api/users/me').set('Authorization', `Bearer ${accessToken}`).expect(401);
    });

    it('returns 401 without a token', async () => {
      await http().get('/api/users/me').expect(401);
    });

    it('returns 401 for an expired token', async () => {
      const { userId } = await register();
      const expired = await app.get(JwtService).signAsync({ sub: userId }, { expiresIn: -10 });
      await http().get('/api/users/me').set('Authorization', `Bearer ${expired}`).expect(401);
    });

    it('returns 401 for a token signed with another secret', async () => {
      const { userId } = await register();
      const forged = await new JwtService({
        secret: 'some-other-secret-of-sufficient-length',
      }).signAsync({ sub: userId });
      await http().get('/api/users/me').set('Authorization', `Bearer ${forged}`).expect(401);
    });

    it('returns 401 for an unsigned "alg: none" token', async () => {
      const { userId } = await register();
      const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url');
      const unsigned = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({ sub: userId })}.`;
      await http().get('/api/users/me').set('Authorization', `Bearer ${unsigned}`).expect(401);
    });

    it('returns 401 for a tampered payload', async () => {
      const { accessToken } = await register();
      const [header, , signature] = accessToken.split('.');
      const payload = Buffer.from(JSON.stringify({ sub: crypto.randomUUID() })).toString(
        'base64url',
      );
      await http()
        .get('/api/users/me')
        .set('Authorization', `Bearer ${String(header)}.${payload}.${String(signature)}`)
        .expect(401);
    });
  });

  describe('POST /api/auth/refresh', () => {
    it('returns a new access token and rotates the cookie', async () => {
      const { refreshToken, userId } = await register();
      const response = await refreshWith(refreshToken).expect(200);

      const { accessToken } = refreshResponseSchema.parse(response.body);
      const rotated = refreshCookieValue(response);
      expect(rotated).toBeDefined();
      expect(rotated).not.toBe(refreshToken);

      const me = await http().get('/api/users/me').set('Authorization', `Bearer ${accessToken}`);
      expect(me.status).toBe(200);
      expect((me.body as { id: string }).id).toBe(userId);
    });

    it('on reuse of an old token, rejects it and revokes the token that replaced it', async () => {
      const { refreshToken } = await register();
      const first = await refreshWith(refreshToken).expect(200);
      const rotated = refreshCookieValue(first);
      if (!rotated) throw new Error('refresh did not rotate the cookie');

      const reuse = await refreshWith(refreshToken).expect(401);
      expect(setCookieHeader(reuse)).toMatch(new RegExp(`^${REFRESH_COOKIE_NAME}=;`)); // cleared

      // The revocation must have been committed, not rolled back with the error.
      await refreshWith(rotated).expect(401);
    });

    it('lets only one of two concurrent refreshes with the same token succeed', async () => {
      const { refreshToken } = await register();
      const results = await Promise.all([refreshWith(refreshToken), refreshWith(refreshToken)]);

      expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
      // The loser counts as reuse, so the winner's new token is revoked too.
      const winner = results.find((r) => r.status === 200);
      const winnerToken = winner && refreshCookieValue(winner);
      if (!winnerToken) throw new Error('no refresh succeeded');
      await refreshWith(winnerToken).expect(401);
    });

    it('rejects an expired refresh token', async () => {
      const { refreshToken } = await register();
      await prisma.refreshToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
      await refreshWith(refreshToken).expect(401);
    });

    it('rejects a request without the cookie', async () => {
      await http().post('/api/auth/refresh').expect(401);
    });
  });

  describe('POST /api/auth/logout', () => {
    it('clears the cookie and ends the session', async () => {
      const { refreshToken } = await register();
      const response = await http()
        .post('/api/auth/logout')
        .set('Cookie', `${REFRESH_COOKIE_NAME}=${refreshToken}`)
        .expect(204);
      expect(setCookieHeader(response)).toMatch(new RegExp(`^${REFRESH_COOKIE_NAME}=;`));
      await refreshWith(refreshToken).expect(401);
    });

    it('succeeds without a cookie', async () => {
      await http().post('/api/auth/logout').expect(204);
    });
  });

  describe('public routes', () => {
    it('serves /health and /api without a token', async () => {
      await http().get('/health').expect(200);
      await http().get('/api').expect(200);
    });
  });
});
