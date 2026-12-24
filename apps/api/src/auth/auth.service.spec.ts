import { randomUUID } from 'node:crypto';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { parseEnv } from '../config/env.schema';
import { Prisma, type RefreshToken, type User } from '../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { AuthService, EMAIL_TAKEN_MESSAGE, INVALID_CREDENTIALS_MESSAGE } from './auth.service';
import { hashPassword } from './password';
import { hashRefreshToken } from './refresh-tokens';

const config = parseEnv({
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  JWT_ACCESS_SECRET: 'unit-test-secret-that-is-long-enough',
  REFRESH_TOKEN_TTL_DAYS: '30',
});

type Where<T> = Partial<{ [K in keyof T]: T[K] }>;

function matches<T extends object>(row: T, where: Where<T>): boolean {
  return Object.entries(where).every(([key, value]) => row[key as keyof T] === value);
}

/**
 * Just enough of Prisma for AuthService: rows in arrays, equality-only filters.
 * Concurrency is covered by the integration tests against real Postgres.
 */
class FakePrisma {
  readonly users: User[] = [];
  readonly refreshTokens: RefreshToken[] = [];

  readonly user = {
    create: ({
      data,
    }: {
      data: Pick<User, 'email' | 'displayName' | 'passwordHash'> & Partial<User>;
    }) => {
      if (this.users.some((u) => u.email === data.email)) {
        throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        });
      }
      const user: User = { id: randomUUID(), locale: 'he', createdAt: new Date(), ...data };
      this.users.push(user);
      return Promise.resolve(user);
    },
    findUnique: ({ where }: { where: Where<User> }) =>
      Promise.resolve(this.users.find((u) => matches(u, where)) ?? null),
  };

  readonly refreshToken = {
    create: ({
      data,
    }: {
      data: Pick<RefreshToken, 'userId' | 'familyId' | 'tokenHash' | 'expiresAt'>;
    }) => {
      const row: RefreshToken = {
        id: randomUUID(),
        usedAt: null,
        revokedAt: null,
        createdAt: new Date(),
        ...data,
      };
      this.refreshTokens.push(row);
      return Promise.resolve(row);
    },
    findUnique: ({ where }: { where: Where<RefreshToken> }) =>
      Promise.resolve(this.refreshTokens.find((t) => matches(t, where)) ?? null),
    updateMany: ({ where, data }: { where: Where<RefreshToken>; data: Partial<RefreshToken> }) => {
      const rows = this.refreshTokens.filter((t) => matches(t, where));
      for (const row of rows) Object.assign(row, data);
      return Promise.resolve({ count: rows.length });
    },
  };

  $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> {
    return fn(this);
  }
}

describe('AuthService', () => {
  let prisma: FakePrisma;
  let jwt: JwtService;
  let auth: AuthService;

  const registration = {
    email: 'dana@example.com',
    password: 'correct horse',
    displayName: 'Dana',
  };

  beforeEach(() => {
    prisma = new FakePrisma();
    jwt = new JwtService({
      secret: config.JWT_ACCESS_SECRET,
      signOptions: { algorithm: 'HS256', expiresIn: config.JWT_ACCESS_TTL_SECONDS },
      verifyOptions: { algorithms: ['HS256'] },
    });
    // The fake implements only the calls AuthService makes; the cast is test-only.
    auth = new AuthService(prisma as unknown as PrismaService, jwt, config);
  });

  async function subjectOf(accessToken: string): Promise<unknown> {
    const claims = await jwt.verifyAsync<{ sub: string }>(accessToken);
    return claims.sub;
  }

  describe('register', () => {
    it('stores an argon2id hash, never the password, and starts a session', async () => {
      const session = await auth.register(registration);

      const [stored] = prisma.users;
      expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
      expect(JSON.stringify(prisma.users)).not.toContain(registration.password);
      expect(session.user).toEqual({
        id: stored?.id,
        email: 'dana@example.com',
        displayName: 'Dana',
        locale: 'he',
        createdAt: stored?.createdAt.toISOString(),
      });
      expect(session.user).not.toHaveProperty('passwordHash');
      expect(await subjectOf(session.accessToken)).toBe(stored?.id);
    });

    it('stores only the hash of the refresh token, expiring after the configured days', async () => {
      const before = Date.now();
      const session = await auth.register(registration);

      const [token] = prisma.refreshTokens;
      expect(token?.tokenHash).toBe(hashRefreshToken(session.refreshToken));
      expect(JSON.stringify(prisma.refreshTokens)).not.toContain(session.refreshToken);
      const days = ((token?.expiresAt.getTime() ?? 0) - before) / 86_400_000;
      expect(days).toBeCloseTo(30, 2);
    });

    it('keeps the requested locale', async () => {
      const session = await auth.register({ ...registration, locale: 'en' });
      expect(session.user.locale).toBe('en');
    });

    it('rejects a taken email with 409', async () => {
      await auth.register(registration);
      await expect(auth.register(registration)).rejects.toThrow(
        new ConflictException(EMAIL_TAKEN_MESSAGE),
      );
    });

    it('rethrows database errors other than a unique violation', async () => {
      const failure = new Error('connection lost');
      prisma.user.create = () => Promise.reject(failure);
      await expect(auth.register(registration)).rejects.toBe(failure);
    });
  });

  describe('login', () => {
    beforeEach(async () => {
      prisma.users.push({
        id: randomUUID(),
        email: 'dana@example.com',
        displayName: 'Dana',
        passwordHash: await hashPassword('correct horse'),
        locale: 'he',
        createdAt: new Date(),
      });
    });

    it('returns a session for the right password', async () => {
      const session = await auth.login({ email: 'dana@example.com', password: 'correct horse' });
      expect(session.user.email).toBe('dana@example.com');
      expect(prisma.refreshTokens).toHaveLength(1);
    });

    it.each([
      ['a wrong password', { email: 'dana@example.com', password: 'wrong horse' }],
      ['an unknown email', { email: 'nobody@example.com', password: 'correct horse' }],
    ])('gives the same 401 for %s', async (_case, credentials) => {
      await expect(auth.login(credentials)).rejects.toThrow(
        new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE),
      );
      expect(prisma.refreshTokens).toHaveLength(0);
    });

    it('starts a separate token family for each login', async () => {
      const credentials = { email: 'dana@example.com', password: 'correct horse' };
      await auth.login(credentials);
      await auth.login(credentials);
      const [first, second] = prisma.refreshTokens;
      expect(first?.familyId).not.toBe(second?.familyId);
    });
  });

  describe('refresh', () => {
    it('rotates: marks the old token used and issues a new one in the same family', async () => {
      const session = await auth.register(registration);
      const tokens = await auth.refresh(session.refreshToken);

      expect(tokens.refreshToken).not.toBe(session.refreshToken);
      expect(await subjectOf(tokens.accessToken)).toBe(session.user.id);
      const [old, fresh] = prisma.refreshTokens;
      expect(old?.usedAt).toBeInstanceOf(Date);
      expect(fresh?.tokenHash).toBe(hashRefreshToken(tokens.refreshToken));
      expect(fresh?.familyId).toBe(old?.familyId);
      expect(fresh?.usedAt).toBeNull();
    });

    it('treats a reused token as theft and revokes the whole family', async () => {
      const session = await auth.register(registration);
      const rotated = await auth.refresh(session.refreshToken);

      await expect(auth.refresh(session.refreshToken)).rejects.toThrow(UnauthorizedException);

      expect(prisma.refreshTokens.every((t) => t.revokedAt !== null)).toBe(true);
      await expect(auth.refresh(rotated.refreshToken)).rejects.toThrow(UnauthorizedException);
    });

    it('does not touch other sessions of the same user when one is revoked', async () => {
      const first = await auth.register(registration);
      const second = await auth.login(registration);
      await auth.refresh(first.refreshToken);
      await expect(auth.refresh(first.refreshToken)).rejects.toThrow(UnauthorizedException);

      await expect(auth.refresh(second.refreshToken)).resolves.toHaveProperty('accessToken');
    });

    it.each([
      ['no token', undefined],
      ['an empty token', ''],
      ['an unknown token', 'not-a-real-token'],
    ])('rejects %s', async (_case, token) => {
      await expect(auth.refresh(token)).rejects.toThrow(UnauthorizedException);
    });

    it('rejects an expired token', async () => {
      const session = await auth.register(registration);
      const [token] = prisma.refreshTokens;
      if (token) token.expiresAt = new Date(Date.now() - 1000);
      await expect(auth.refresh(session.refreshToken)).rejects.toThrow(UnauthorizedException);
    });

    it('rejects a revoked token', async () => {
      const session = await auth.register(registration);
      await auth.logout(session.refreshToken);
      await expect(auth.refresh(session.refreshToken)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('logout', () => {
    it('revokes every token in the session family', async () => {
      const session = await auth.register(registration);
      const rotated = await auth.refresh(session.refreshToken);
      await auth.logout(rotated.refreshToken);
      expect(prisma.refreshTokens.every((t) => t.revokedAt !== null)).toBe(true);
    });

    it.each([
      ['no token', undefined],
      ['an unknown token', 'not-a-real-token'],
    ])('succeeds quietly with %s', async (_case, token) => {
      await expect(auth.logout(token)).resolves.toBeUndefined();
    });
  });
});
