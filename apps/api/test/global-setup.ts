// Jest global setup for integration tests (test tooling, not application code).
// Points DATABASE_URL at a separate "<db>_test" database and applies all migrations
// (`prisma migrate deploy` creates the database if it does not exist), so tests
// never touch the development database.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const API_DIR = path.join(__dirname, '..');
const ROOT_ENV_FILE = path.join(API_DIR, '..', '..', '.env');

export default function globalSetup(): void {
  if (existsSync(ROOT_ENV_FILE)) {
    process.loadEnvFile(ROOT_ENV_FILE);
  }
  const baseUrl = process.env.DATABASE_URL;
  if (!baseUrl) {
    throw new Error('DATABASE_URL must be set (see .env.example) to run integration tests');
  }

  const testUrl = new URL(baseUrl);
  testUrl.pathname = `${testUrl.pathname}_test`;

  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    cwd: API_DIR,
    env: { ...process.env, DATABASE_URL: testUrl.toString() },
    stdio: 'pipe',
    // pnpm is a .cmd shim on Windows, which needs a shell to run.
    shell: process.platform === 'win32',
  });

  // Inherited by the test workers.
  process.env.DATABASE_URL = testUrl.toString();
  process.env.NODE_ENV = 'test';
  process.env.LOG_LEVEL = 'silent';
}
