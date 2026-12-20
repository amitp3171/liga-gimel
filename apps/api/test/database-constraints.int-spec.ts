import { DataProvider, Prisma } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, type TestApp } from './create-test-app';

describe('database constraints (integration)', () => {
  let app: TestApp;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await prisma.$executeRaw`TRUNCATE "Prediction", "Match", "Team", "LeagueCompetition",
      "LeagueMember", "League", "Competition", "User", "SyncRun" CASCADE`;
  });

  afterAll(async () => {
    await app.close();
  });

  async function createUserAndMatch(): Promise<{ userId: string; matchId: string }> {
    const provider = DataProvider.REPLAY;
    const user = await prisma.user.create({
      data: { email: 'dana@example.com', displayName: 'Dana', passwordHash: 'not-a-real-hash' },
    });
    const competition = await prisma.competition.create({
      data: { provider, externalId: 'c1', name: 'Test League', season: '2026/27' },
    });
    const [home, away] = await Promise.all(
      ['t1', 't2'].map((externalId) =>
        prisma.team.create({
          data: { provider, externalId, name: externalId, shortName: externalId },
        }),
      ),
    );
    if (!home || !away) throw new Error('Expected two teams to be created');
    const match = await prisma.match.create({
      data: {
        provider,
        externalId: 'm1',
        competitionId: competition.id,
        homeTeamId: home.id,
        awayTeamId: away.id,
        kickoffAt: new Date('2026-12-26T12:30:00Z'),
      },
    });
    return { userId: user.id, matchId: match.id };
  }

  it('allows one prediction per user per match', async () => {
    const { userId, matchId } = await createUserAndMatch();
    await prisma.prediction.create({ data: { userId, matchId, homeGoals: 2, awayGoals: 1 } });

    await expect(
      prisma.prediction.create({ data: { userId, matchId, homeGoals: 0, awayGoals: 0 } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it.each([
    ['negative home goals', { homeGoals: -1, awayGoals: 0 }],
    ['negative away goals', { homeGoals: 0, awayGoals: -1 }],
    ['negative points', { homeGoals: 1, awayGoals: 1, points: -3 }],
  ])('rejects a prediction with %s', async (_case, values) => {
    const { userId, matchId } = await createUserAndMatch();

    await expect(
      prisma.prediction.create({ data: { userId, matchId, ...values } }),
    ).rejects.toThrow(/Prediction_(goals|points)_nonnegative/);
  });

  it('rejects a negative match score', async () => {
    const { matchId } = await createUserAndMatch();

    await expect(
      prisma.match.update({ where: { id: matchId }, data: { homeScore: -1, awayScore: 0 } }),
    ).rejects.toThrow(/Match_scores_nonnegative/);
  });

  it('rejects a match where a team plays itself', async () => {
    const { matchId } = await createUserAndMatch();
    const match = await prisma.match.findUniqueOrThrow({ where: { id: matchId } });

    await expect(
      prisma.match.update({ where: { id: matchId }, data: { awayTeamId: match.homeTeamId } }),
    ).rejects.toThrow(/Match_distinct_teams/);
  });

  it('rejects a duplicate email', async () => {
    const data = { email: 'dana@example.com', displayName: 'Dana', passwordHash: 'x' };
    await prisma.user.create({ data });

    await expect(prisma.user.create({ data })).rejects.toBeInstanceOf(
      Prisma.PrismaClientKnownRequestError,
    );
  });
});
