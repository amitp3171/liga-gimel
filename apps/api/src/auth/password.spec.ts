import { getDummyPasswordHash, hashPassword, verifyPassword } from './password';

describe('password hashing', () => {
  it('produces an argon2id hash that verifies only the original password', async () => {
    const hash = await hashPassword('correct horse');
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(hash).not.toContain('correct horse');
    await expect(verifyPassword(hash, 'correct horse')).resolves.toBe(true);
    await expect(verifyPassword(hash, 'Correct horse')).resolves.toBe(false);
  });

  it('salts every hash', async () => {
    expect(await hashPassword('same')).not.toBe(await hashPassword('same'));
  });

  it('treats a malformed stored hash as a mismatch instead of throwing', async () => {
    await expect(verifyPassword('not-a-hash', 'anything')).resolves.toBe(false);
  });

  it('builds the dummy hash once and it matches no ordinary password', async () => {
    const first = await getDummyPasswordHash();
    expect(await getDummyPasswordHash()).toBe(first);
    expect(first).toMatch(/^\$argon2id\$/);
    await expect(verifyPassword(first, 'password')).resolves.toBe(false);
  });
});
