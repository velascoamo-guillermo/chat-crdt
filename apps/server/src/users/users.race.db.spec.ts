import { ConflictException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

/**
 * T15 fix 3: the concurrent-PUT race against a REAL Postgres, in a throwaway
 * schema (migrations applied there, dropped afterwards; nothing in `public`
 * is touched). The fake-Prisma controller spec only proves the P2002 -> 409
 * mapping; this proves the unique index (and the transaction rollback)
 * actually decide the race. The control test drops the index and shows both
 * writers win, so the test above it can fail.
 *
 * DATABASE_URL, falling back to the dev default documented in bench/run.ts.
 * Skipped (loudly) when Postgres isn't reachable.
 */
const BASE_URL = process.env.DATABASE_URL ?? 'postgresql://chatcrdt:chatcrdt@localhost:5432/chatcrdt';
const SCHEMA = `race_${randomBytes(4).toString('hex')}`;

function schemaUrl(): string {
  const url = new URL(BASE_URL);
  url.searchParams.set('schema', SCHEMA);
  return url.toString();
}

const KEY = 'pk-race-shared-key';

describe('PUT /users/me/public-key race (real Postgres)', () => {
  let db: PrismaClient;
  let ready = false;

  beforeAll(async () => {
    const client = new PrismaClient({ datasources: { db: { url: schemaUrl() } } });
    try {
      await client.$connect();
      await client.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS "${SCHEMA}"`);
    } catch (err) {
      console.warn(`[users.race.db.spec] Postgres unreachable, skipping: ${(err as Error).message.split('\n')[0]}`);
      await client.$disconnect().catch(() => undefined);
      return;
    }
    execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
      cwd: `${__dirname}/../..`,
      env: { ...process.env, DATABASE_URL: schemaUrl() },
      stdio: 'pipe',
    });
    db = client;
    ready = true;
  }, 120_000);

  afterAll(async () => {
    if (!db) return;
    await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await db.$disconnect();
  });

  /** A service whose duplicate pre-check waits until both requests ran it. */
  function racingService(): UsersService {
    let arrived = 0;
    let release!: () => void;
    const bothChecked = new Promise<void>((r) => (release = r));
    const prisma = {
      user: {
        findFirst: async (args: Parameters<PrismaClient['user']['findFirst']>[0]) => {
          const found = await db.user.findFirst(args);
          if (++arrived === 2) release();
          await bothChecked;
          return found;
        },
        update: (args: Parameters<PrismaClient['user']['update']>[0]) => db.user.update(args),
      },
      roomKeyGrant: db.roomKeyGrant,
      $transaction: db.$transaction.bind(db),
    };
    return new UsersService(prisma as unknown as PrismaService);
  }

  async function seed(tag: string): Promise<{ aId: string; bId: string; roomId: string }> {
    await db.roomKeyGrant.deleteMany();
    await db.user.deleteMany();
    await db.room.deleteMany();
    const room = await db.room.create({ data: { name: `room-${tag}` } });
    const mk = (n: string) =>
      db.user.create({
        data: { email: `${n}-${tag}@race.test`, username: `${n}-${tag}`, password: 'x', publicKey: `old-${n}`, publicKeyFp: `fp-old-${n}` },
      });
    const [a, b] = [await mk('a'), await mk('b')];
    for (const u of [a, b]) {
      await db.roomKeyGrant.create({
        data: { roomId: room.id, userId: u.id, keyId: 1, wrappedKey: 'w', recipientKeyFp: `fp-old-${u.id}` },
      });
    }
    return { aId: a.id, bId: b.id, roomId: room.id };
  }

  async function raceBoth(aId: string, bId: string): Promise<{ [id: string]: 200 | 409 }> {
    const service = racingService();
    const run = async (id: string): Promise<200 | 409> => {
      try {
        await service.setPublicKey(id, KEY);
        return 200;
      } catch (err) {
        if (err instanceof ConflictException) return 409;
        throw err;
      }
    };
    const [a, b] = await Promise.all([run(aId), run(bId)]);
    return { [aId]: a, [bId]: b };
  }

  it('lets exactly one of two concurrent PUTs of the same key win; the loser keeps its grants', async () => {
    if (!ready) return;
    const { aId, bId, roomId } = await seed('idx');

    const result = await raceBoth(aId, bId);

    expect(Object.values(result).sort()).toEqual([200, 409]);
    const winner = Object.keys(result).find((id) => result[id] === 200) as string;
    const loser = winner === aId ? bId : aId;
    expect(await db.user.count({ where: { publicKey: KEY } })).toBe(1);
    // Winner's republish deleted its grants; the loser's delete rolled back.
    expect(await db.roomKeyGrant.count({ where: { roomId, userId: winner } })).toBe(0);
    expect(await db.roomKeyGrant.count({ where: { roomId, userId: loser } })).toBe(1);
    expect((await db.user.findUniqueOrThrow({ where: { id: loser } })).publicKeyFp).toBe(`fp-old-${loser === aId ? 'a' : 'b'}`);
  });

  // Control: without the unique index the pre-check race is real, both win.
  // If this ever stops passing, the test above no longer proves the index.
  it('control: with the unique index dropped both PUTs succeed', async () => {
    if (!ready) return;
    await db.$executeRawUnsafe(`DROP INDEX "${SCHEMA}"."User_publicKeyFp_key"`);
    try {
      const { aId, bId } = await seed('noidx');
      const result = await raceBoth(aId, bId);
      expect(Object.values(result)).toEqual([200, 200]);
    } finally {
      await db.user.deleteMany();
      await db.$executeRawUnsafe(`CREATE UNIQUE INDEX "User_publicKeyFp_key" ON "${SCHEMA}"."User"("publicKeyFp")`);
    }
  });
});
