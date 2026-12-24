import { InvalidEnvError, parseEnv } from './env.schema';

const validEnv = {
  DATABASE_URL: 'postgresql://user:secret@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  JWT_ACCESS_SECRET: 'x'.repeat(32),
};

describe('parseEnv', () => {
  it('applies defaults when optional variables are missing', () => {
    expect(parseEnv(validEnv)).toEqual({
      NODE_ENV: 'development',
      API_PORT: 3000,
      DATABASE_URL: validEnv.DATABASE_URL,
      REDIS_URL: validEnv.REDIS_URL,
      LOG_LEVEL: 'info',
      JWT_ACCESS_SECRET: validEnv.JWT_ACCESS_SECRET,
      JWT_ACCESS_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_DAYS: 30,
    });
  });

  it('coerces API_PORT from a string', () => {
    expect(parseEnv({ ...validEnv, API_PORT: '8080' }).API_PORT).toBe(8080);
  });

  it('returns a frozen object', () => {
    expect(Object.isFrozen(parseEnv(validEnv))).toBe(true);
  });

  it.each([
    ['DATABASE_URL missing', { ...validEnv, DATABASE_URL: undefined }, 'DATABASE_URL'],
    [
      'DATABASE_URL not postgres',
      { ...validEnv, DATABASE_URL: 'mysql://localhost/db' },
      'DATABASE_URL',
    ],
    ['REDIS_URL not a URL', { ...validEnv, REDIS_URL: 'localhost:6379' }, 'REDIS_URL'],
    ['API_PORT out of range', { ...validEnv, API_PORT: '70000' }, 'API_PORT'],
    ['API_PORT not a number', { ...validEnv, API_PORT: 'abc' }, 'API_PORT'],
    ['NODE_ENV unknown', { ...validEnv, NODE_ENV: 'staging' }, 'NODE_ENV'],
    ['LOG_LEVEL unknown', { ...validEnv, LOG_LEVEL: 'verbose' }, 'LOG_LEVEL'],
    [
      'JWT_ACCESS_SECRET missing',
      { ...validEnv, JWT_ACCESS_SECRET: undefined },
      'JWT_ACCESS_SECRET',
    ],
    [
      'JWT_ACCESS_SECRET shorter than 32 characters',
      { ...validEnv, JWT_ACCESS_SECRET: 'x'.repeat(31) },
      'JWT_ACCESS_SECRET',
    ],
    [
      'JWT_ACCESS_TTL_SECONDS above an hour',
      { ...validEnv, JWT_ACCESS_TTL_SECONDS: '3601' },
      'JWT_ACCESS_TTL_SECONDS',
    ],
    [
      'REFRESH_TOKEN_TTL_DAYS zero',
      { ...validEnv, REFRESH_TOKEN_TTL_DAYS: '0' },
      'REFRESH_TOKEN_TTL_DAYS',
    ],
  ])('rejects %s', (_case, env, key) => {
    expect(() => parseEnv(env)).toThrow(InvalidEnvError);
    expect(() => parseEnv(env)).toThrow(new RegExp(`${key}:`));
  });

  it('lists every invalid variable at once', () => {
    const error = captureError(() => parseEnv({}));
    expect(error.problems.map((p) => p.split(':')[0])).toEqual([
      'DATABASE_URL',
      'REDIS_URL',
      'JWT_ACCESS_SECRET',
    ]);
  });

  it('never includes variable values in the error', () => {
    const secret = 'super-secret-password';
    const error = captureError(() =>
      parseEnv({
        ...validEnv,
        DATABASE_URL: `mysql://u:${secret}@h/db`,
        API_PORT: secret,
        JWT_ACCESS_SECRET: secret,
      }),
    );
    expect(error.message).not.toContain(secret);
  });
});

function captureError(fn: () => unknown): InvalidEnvError {
  try {
    fn();
  } catch (error) {
    if (error instanceof InvalidEnvError) return error;
    throw error;
  }
  throw new Error('Expected InvalidEnvError to be thrown');
}
