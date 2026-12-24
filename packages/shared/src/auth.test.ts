import { describe, expect, it } from 'vitest';
import {
  emailSchema,
  loginSchema,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  registerSchema,
} from './auth';

const validRegistration = {
  email: 'dana@example.com',
  password: 'correct horse',
  displayName: 'Dana',
};

describe('emailSchema', () => {
  it('trims and lowercases', () => {
    expect(emailSchema.parse('  Dana@Example.COM ')).toBe('dana@example.com');
  });

  it.each(['', 'not-an-email', 'dana@', '@example.com', `${'a'.repeat(250)}@example.com`])(
    'rejects %j',
    (value) => {
      expect(emailSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe('registerSchema', () => {
  it('accepts a valid registration and normalizes fields', () => {
    expect(
      registerSchema.parse({
        ...validRegistration,
        email: ' DANA@example.com',
        displayName: '  Dana ',
        locale: 'en',
      }),
    ).toEqual({ ...validRegistration, locale: 'en' });
  });

  it('leaves locale out when not given', () => {
    expect(registerSchema.parse(validRegistration)).toEqual(validRegistration);
  });

  it.each([
    ['password too short', { password: 'a'.repeat(PASSWORD_MIN_LENGTH - 1) }],
    ['password too long', { password: 'a'.repeat(PASSWORD_MAX_LENGTH + 1) }],
    ['display name too short after trimming', { displayName: ' D ' }],
    ['display name too long', { displayName: 'D'.repeat(41) }],
    ['unsupported locale', { locale: 'fr' }],
    ['missing email', { email: undefined }],
  ])('rejects %s', (_case, override) => {
    expect(registerSchema.safeParse({ ...validRegistration, ...override }).success).toBe(false);
  });

  it('accepts passwords at both length limits', () => {
    for (const length of [PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH]) {
      const password = 'a'.repeat(length);
      expect(registerSchema.safeParse({ ...validRegistration, password }).success).toBe(true);
    }
  });
});

describe('loginSchema', () => {
  it('accepts any non-empty password, even one shorter than the registration minimum', () => {
    expect(loginSchema.parse({ email: 'Dana@example.com', password: 'x' })).toEqual({
      email: 'dana@example.com',
      password: 'x',
    });
  });

  it.each([
    ['empty password', { email: 'dana@example.com', password: '' }],
    ['password too long', { email: 'dana@example.com', password: 'a'.repeat(129) }],
    ['invalid email', { email: 'dana', password: 'secret' }],
  ])('rejects %s', (_case, input) => {
    expect(loginSchema.safeParse(input).success).toBe(false);
  });
});
