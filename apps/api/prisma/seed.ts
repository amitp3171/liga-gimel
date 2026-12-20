// Seeds reference data. Safe to run repeatedly: every write is an upsert.
// Run with: pnpm db:seed (DATABASE_URL comes from the root .env via prisma.config.ts).
import { z } from 'zod';
import { DataProvider } from '../src/generated/prisma/client';
import { createPrismaClient } from '../src/prisma/create-prisma-client';

/** The first league's competitions, with football-data.org's competition IDs. */
const COMPETITIONS = [
  { externalId: '2021', name: 'Premier League' },
  { externalId: '2014', name: 'Primera Division' },
] as const;

/** Placeholder until the Day 5 sync sets the real season from the provider. */
const CURRENT_SEASON = '2026/27';

async function seed(): Promise<void> {
  const databaseUrl = z.url().parse(process.env.DATABASE_URL);
  const prisma = createPrismaClient(databaseUrl);
  try {
    for (const { externalId, name } of COMPETITIONS) {
      const provider = DataProvider.FOOTBALL_DATA_ORG;
      await prisma.competition.upsert({
        where: { provider_externalId: { provider, externalId } },
        create: { provider, externalId, name, season: CURRENT_SEASON },
        update: { name },
      });
    }
    console.log(`Seeded ${String(COMPETITIONS.length)} competitions.`);
  } finally {
    await prisma.$disconnect();
  }
}

seed().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
