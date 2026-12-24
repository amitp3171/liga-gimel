import { randomUUID } from 'node:crypto';
import { argon2id, hash, verify } from 'argon2';

/** Hashes a password with argon2id and the library's default cost settings. */
export function hashPassword(password: string): Promise<string> {
  return hash(password, { type: argon2id });
}

/**
 * Checks a password against a stored hash. A malformed hash counts as a
 * mismatch instead of throwing, so callers have one failure path.
 */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/**
 * A real argon2id hash of a random value. Login checks the password against it
 * when the email is unknown, so "no such user" takes as long as "wrong
 * password" and response times do not reveal which emails are registered.
 */
export function getDummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword(randomUUID());
  return dummyHash;
}
