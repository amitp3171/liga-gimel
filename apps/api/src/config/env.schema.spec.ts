import { InvalidEnvError, parseEnv } from './env.schema';

const validEnv = {
  DATABASE_URL: 'postgresql://user:secret@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
};

describe('parseEnv', () => {
  it('applies defaults when optional variables are missing', () => {
    expect(parseEnv(validEnv)).toEqual({
      NODE_ENV: 'development',
      API_PORT: 3000,
      DATABASE_URL: validEnv.DATABASE_URL,
      REDIS_URL: validEnv.REDIS_URL,
      LOG_LEVEL: 'info',
    });
  });

  it('coerces API_PORT from a string', () => {
    expect(parseEnv({ ...validEnv, API_PORT: '8080' }).API_PORT).toBe(8080);
  });

  it('returns a frozen object', () => {
    expect(Object.isFrozen(parseEnv(validEnv))).toBe(true);
  });

  it.each([
    ['DATABASE_URL missing', { REDIS_URL: validEnv.REDIS_URL }, 'DATABASE_URL'],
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
  ])('rejects %s', (_case, env, key) => {
    expect(() => parseEnv(env)).toThrow(InvalidEnvError);
    expect(() => parseEnv(env)).toThrow(new RegExp(`${key}:`));
  });

  it('lists every invalid variable at once', () => {
    const error = captureError(() => parseEnv({}));
    expect(error.problems.map((p) => p.split(':')[0])).toEqual(['DATABASE_URL', 'REDIS_URL']);
  });

  it('never includes variable values in the error', () => {
    const secret = 'super-secret-password';
    const error = captureError(() =>
      parseEnv({ ...validEnv, DATABASE_URL: `mysql://u:${secret}@h/db`, API_PORT: secret }),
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
