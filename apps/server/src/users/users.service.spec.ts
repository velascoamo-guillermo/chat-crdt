import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { UsersService } from './users.service';
import { PrismaService } from '../prisma/prisma.service';

const mockPrisma = {
  user: {
    update: jest.fn(),
    findUnique: jest.fn(),
    findFirst: jest.fn(),
  },
  roomKeyGrant: {
    deleteMany: jest.fn(),
  },
  $transaction: jest.fn(),
};

describe('UsersService', () => {
  let service: UsersService;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockPrisma.$transaction.mockImplementation((ops: unknown[]) => Promise.all(ops));
    mockPrisma.user.findFirst.mockResolvedValue(null);
    const module = await Test.createTestingModule({
      providers: [UsersService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();
    service = module.get(UsersService);
  });

  describe('setPublicKey', () => {
    it('derives publicKeyFp as a BLAKE2b-512 hex digest of publicKey and stores both on the user', async () => {
      // BLAKE2b, not SHA-256: react-native-libsodium exposes crypto_generichash
      // (BLAKE2b) but no plain SHA-256 primitive, and the mobile client must
      // independently reproduce this exact fingerprint (ADR-010: the uploader
      // supplies recipientKeyFp verbatim) — so both sides need a hash
      // algorithm they can both compute. 64-byte output = 128 hex chars,
      // matching Node's `blake2b512` digest length.
      mockPrisma.user.update.mockResolvedValue({});

      const result = await service.setPublicKey('user-1', 'pubkey-bytes-base64');

      expect(result.publicKeyFp).toMatch(/^[0-9a-f]{128}$/);
      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { publicKey: 'pubkey-bytes-base64', publicKeyFp: result.publicKeyFp },
      });
    });

    it('matches a hardcoded expected digest for a known input (code review round 1, Important #8 — cross-side fp pin)', async () => {
      // Same pinned input/output pair as
      // apps/mobile/src/crypto/keyFlows.test.ts's computePublicKeyFp pin
      // test — the mobile client independently recomputes this exact
      // fingerprint for RoomKeyGrant.recipientKeyFp (ADR-010: supplied
      // verbatim by the uploader), so both implementations must agree
      // bit-for-bit on the same input or a legitimately-granted member's
      // grant would never match here and dead-end silently in
      // getPending() forever.
      mockPrisma.user.update.mockResolvedValue({});

      const result = await service.setPublicKey('user-1', 'e2ee-fp-pin-test-vector');

      expect(result.publicKeyFp).toBe(
        '009be997ee9932add4e77a198900627bd485de0f425d7f0b7143122bfa05b14a702a2ae7fb9f081b19d12cf766f4bcb2897f54453c13ee2953dceed5ddaf6226'
      );
    });

    it('is deterministic — same publicKey always yields the same fingerprint', async () => {
      mockPrisma.user.update.mockResolvedValue({});
      const a = await service.setPublicKey('user-1', 'same-key');
      const b = await service.setPublicKey('user-2', 'same-key');
      expect(a.publicKeyFp).toBe(b.publicKeyFp);
    });

    it('deletes every stale RoomKeyGrant row for this user across all rooms in the same transaction as the update (ADR-010 reinstall handling)', async () => {
      mockPrisma.user.update.mockResolvedValue({});

      await service.setPublicKey('user-1', 'new-key-after-reinstall');

      expect(mockPrisma.roomKeyGrant.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    });
    // T15: a published key is how a device recognises its own legacy
    // keypair, so one user must not be able to claim another user's key.
    it("rejects a public key another user already published, leaving that user's grants alone", async () => {
      mockPrisma.user.findFirst.mockResolvedValue({ id: 'user-2' });

      await expect(service.setPublicKey('user-1', 'someone-elses-key')).rejects.toThrow(ConflictException);
      expect(mockPrisma.user.findFirst).toHaveBeenCalledWith({
        where: { publicKeyFp: expect.stringMatching(/^[0-9a-f]{128}$/), NOT: { id: 'user-1' } },
        select: { id: true },
      });
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    // T15 fix 2: the check above races; the unique index on publicKeyFp is
    // what actually holds, and its violation must read as the same 409.
    it('maps a unique violation on publicKeyFp (lost race) to ConflictException', async () => {
      mockPrisma.$transaction.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed on the fields: (`publicKeyFp`)', {
          code: 'P2002',
          clientVersion: 'test',
          meta: { target: ['publicKeyFp'] },
        }),
      );

      await expect(service.setPublicKey('user-1', 'raced-key')).rejects.toThrow(ConflictException);
    });

    it('rethrows a unique violation on another field instead of reporting a taken key', async () => {
      const other = new Prisma.PrismaClientKnownRequestError('Unique constraint failed on the fields: (`email`)', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['email'] },
      });
      mockPrisma.$transaction.mockRejectedValue(other);

      await expect(service.setPublicKey('user-1', 'k')).rejects.toBe(other);
    });

    it('does not swallow other database errors', async () => {
      const boom = new Error('connection lost');
      mockPrisma.$transaction.mockRejectedValue(boom);

      await expect(service.setPublicKey('user-1', 'k')).rejects.toBe(boom);
    });
  });

  // T15: lets a device compare its local identity with what's published,
  // so a key replaced on another device is detected instead of overwritten.
  describe('getPublicKey', () => {
    it("returns the user's published key and fingerprint", async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ publicKey: 'pub', publicKeyFp: 'fp' });

      await expect(service.getPublicKey('user-1')).resolves.toEqual({ publicKey: 'pub', publicKeyFp: 'fp' });
      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        select: { publicKey: true, publicKeyFp: true },
      });
    });

    it('returns nulls when nothing has been published yet', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ publicKey: null, publicKeyFp: null });

      await expect(service.getPublicKey('user-1')).resolves.toEqual({ publicKey: null, publicKeyFp: null });
    });

    it('throws NotFound for an unknown user', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(service.getPublicKey('ghost')).rejects.toThrow(NotFoundException);
    });
  });
});
