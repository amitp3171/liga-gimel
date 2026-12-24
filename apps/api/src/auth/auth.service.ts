import { randomUUID } from 'node:crypto';
import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { LoginData, RegisterData, UserDto } from '@liga-gimel/shared';
import { APP_CONFIG } from '../config/config.module';
import type { AppConfig } from '../config/env.schema';
import { Prisma, type User } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { toUserDto } from '../users/user.dto';
import { getDummyPasswordHash, hashPassword, verifyPassword } from './password';
import { generateRefreshToken, hashRefreshToken, refreshTokenExpiresAt } from './refresh-tokens';

export const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';
export const EMAIL_TAKEN_MESSAGE = 'Email is already registered';

/** A new access token plus the refresh token for the cookie. */
export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export interface AuthSession extends TokenPair {
  user: UserDto;
}

type RotationOutcome =
  | { kind: 'rotated'; userId: string; refreshToken: string; refreshExpiresAt: Date }
  | { kind: 'invalid' }
  | { kind: 'reused' };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Creates the account and logs it in. 409 if the email is taken. */
  async register(data: RegisterData): Promise<AuthSession> {
    const passwordHash = await hashPassword(data.password);
    let user: User;
    try {
      user = await this.prisma.user.create({
        data: {
          email: data.email,
          displayName: data.displayName,
          passwordHash,
          ...(data.locale && { locale: data.locale }),
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(EMAIL_TAKEN_MESSAGE);
      throw error;
    }
    return this.startSession(user);
  }

  /** The same 401 for an unknown email and a wrong password, taking the same time. */
  async login(data: LoginData): Promise<AuthSession> {
    const user = await this.prisma.user.findUnique({ where: { email: data.email } });
    if (!user) {
      await verifyPassword(await getDummyPasswordHash(), data.password);
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }
    if (!(await verifyPassword(user.passwordHash, data.password))) {
      throw new UnauthorizedException(INVALID_CREDENTIALS_MESSAGE);
    }
    return this.startSession(user);
  }

  /**
   * Exchanges a refresh token for a new one in the same family (rotation).
   * Presenting a token that was already exchanged means it was copied: the
   * whole family is revoked, which logs out both the thief and the user.
   */
  async refresh(token: string | undefined): Promise<TokenPair> {
    if (!token) throw new UnauthorizedException();
    const outcome = await this.rotate(hashRefreshToken(token), new Date());
    if (outcome.kind !== 'rotated') throw new UnauthorizedException();
    return {
      accessToken: await this.signAccessToken(outcome.userId),
      refreshToken: outcome.refreshToken,
      refreshExpiresAt: outcome.refreshExpiresAt,
    };
  }

  /** Ends the session the token belongs to. Succeeds even for unknown tokens. */
  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(token) },
      select: { familyId: true },
    });
    if (!record) return;
    await this.prisma.refreshToken.updateMany({
      where: { familyId: record.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * Runs in one transaction. The revocation on reuse must commit, so the
   * outcome is returned and turned into an error only after the transaction.
   */
  private rotate(tokenHash: string, now: Date): Promise<RotationOutcome> {
    return this.prisma.$transaction(async (tx): Promise<RotationOutcome> => {
      const record = await tx.refreshToken.findUnique({ where: { tokenHash } });
      if (!record) return { kind: 'invalid' };
      if (record.revokedAt !== null || record.expiresAt <= now) return { kind: 'invalid' };

      // Claim the token only if it is still unused. Of two concurrent requests
      // with the same token, the second waits on the row lock, then matches no
      // row, and is treated as reuse.
      const claimed = await tx.refreshToken.updateMany({
        where: { id: record.id, usedAt: null, revokedAt: null },
        data: { usedAt: now },
      });
      if (claimed.count === 0) {
        await tx.refreshToken.updateMany({
          where: { familyId: record.familyId, revokedAt: null },
          data: { revokedAt: now },
        });
        return { kind: 'reused' };
      }

      const refreshToken = generateRefreshToken();
      const refreshExpiresAt = refreshTokenExpiresAt(now, this.config.REFRESH_TOKEN_TTL_DAYS);
      await tx.refreshToken.create({
        data: {
          userId: record.userId,
          familyId: record.familyId,
          tokenHash: hashRefreshToken(refreshToken),
          expiresAt: refreshExpiresAt,
        },
      });
      return { kind: 'rotated', userId: record.userId, refreshToken, refreshExpiresAt };
    });
  }

  /** Starts a new token family (one per login). */
  private async startSession(user: User): Promise<AuthSession> {
    const refreshToken = generateRefreshToken();
    const refreshExpiresAt = refreshTokenExpiresAt(new Date(), this.config.REFRESH_TOKEN_TTL_DAYS);
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        familyId: randomUUID(),
        tokenHash: hashRefreshToken(refreshToken),
        expiresAt: refreshExpiresAt,
      },
    });
    return {
      accessToken: await this.signAccessToken(user.id),
      refreshToken,
      refreshExpiresAt,
      user: toUserDto(user),
    };
  }

  private signAccessToken(userId: string): Promise<string> {
    return this.jwt.signAsync({ sub: userId });
  }
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
