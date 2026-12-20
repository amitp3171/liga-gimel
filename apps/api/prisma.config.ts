// Prisma CLI configuration (tooling, not application code). The app itself reads
// env only through src/config. Variables already set in the environment win over
// the root .env file, so CI and tests can override DATABASE_URL.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'prisma/config';

const rootEnvFile = path.join(__dirname, '..', '..', '.env');
if (existsSync(rootEnvFile)) {
  process.loadEnvFile(rootEnvFile);
}

export default defineConfig({
  schema: path.join('prisma', 'schema.prisma'),
  migrations: {
    path: path.join('prisma', 'migrations'),
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Empty when unset so `prisma generate` works without a database (e.g. in Docker builds).
    url: process.env.DATABASE_URL ?? '',
  },
});
