import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';

export interface PublicKeyResult {
  publicKey: string;
  publicKeyFp: string;
}

export interface PublishedKey {
  publicKey: string | null;
  publicKeyFp: string | null;
}

// Only the fp index means "key taken"; any other unique violation is a bug to
// surface, not a conflict to report. Postgres reports the fields, but fall
// back to the index name ("User_publicKeyFp_key") in case it reports that.
function isPublicKeyFpViolation(err: unknown): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') return false;
  const target = err.meta?.target;
  if (Array.isArray(target)) return target.includes('publicKeyFp');
  return typeof target === 'string' && target.includes('publicKeyFp');
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * ADR-010: publishes (or republishes) this user's X25519 public key.
   *
   * publicKeyFp is derived server-side as BLAKE2b-512 hex ('blake2b512',
   * unkeyed, 64-byte digest) rather than SHA-256. Deviation flagged: the ADR
   * says "a hash of it" without naming an algorithm; BLAKE2b was picked
   * because react-native-libsodium (this ADR's chosen mobile crypto library)
   * exposes crypto_generichash (BLAKE2b) but no plain SHA-256 primitive, and
   * the mobile client independently recomputes this exact fingerprint for
   * RoomKeyGrant.recipientKeyFp (the uploader supplies it verbatim — see
   * room-keys.service.ts) — both sides need a hash they can both compute,
   * and Node's crypto module can produce the identical BLAKE2b-512 digest
   * via 'blake2b512' for the server-side comparison in
   * RoomKeysService.getPending to line up bit-for-bit.
   *
   * Republishing (reinstall / new device) deletes every RoomKeyGrant row
   * this user held — they're ciphertext sealed to a now-dead private key,
   * permanently unusable — in the same transaction as the key update, which
   * puts every one of this user's (room, epoch) pairs back into
   * GET /rooms/:id/keys/pending automatically (Multi-device / reinstall,
   * ADR-010).
   *
   * T15: a key already published by another user is refused. Public keys
   * are visible to every room member, and a device decides whether its
   * pre-T15 keypair belongs to the signed-in user by comparing it with the
   * published key — so a copied key must not become a claim on it.
   */
  async setPublicKey(userId: string, publicKey: string): Promise<PublicKeyResult> {
    const publicKeyFp = createHash('blake2b512').update(publicKey).digest('hex');

    const holder = await this.prisma.user.findFirst({
      where: { publicKeyFp, NOT: { id: userId } },
      select: { id: true },
    });
    if (holder) throw new ConflictException('Public key already in use');

    // The check above is check-then-write; two concurrent PUTs of one key can
    // both pass it. The unique index on publicKeyFp decides the race, and the
    // loser's transaction (grant delete included) rolls back.
    try {
      await this.prisma.$transaction([
        this.prisma.roomKeyGrant.deleteMany({ where: { userId } }),
        this.prisma.user.update({ where: { id: userId }, data: { publicKey, publicKeyFp } }),
      ]);
    } catch (err) {
      if (isPublicKeyFpViolation(err)) {
        throw new ConflictException('Public key already in use');
      }
      throw err;
    }

    return { publicKey, publicKeyFp };
  }

  /**
   * T15: what this user currently has published, so a device can check its
   * local identity against it before using or republishing anything.
   */
  async getPublicKey(userId: string): Promise<PublishedKey> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { publicKey: true, publicKeyFp: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return { publicKey: user.publicKey, publicKeyFp: user.publicKeyFp };
  }
}
