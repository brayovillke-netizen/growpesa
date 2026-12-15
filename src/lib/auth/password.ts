import crypto from 'crypto';

const KEY_LEN = 64;

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, KEY_LEN).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(
  plain: string,
  stored: string | null | undefined
): { ok: boolean; needsRehash: boolean } {
  const s = String(stored || '');
  if (!s) return { ok: false, needsRehash: false };

  // Legacy plaintext password (before hashing)
  if (!s.startsWith('scrypt:')) {
    return { ok: s === plain, needsRehash: s === plain };
  }

  const parts = s.split(':');
  if (parts.length !== 3) return { ok: false, needsRehash: false };

  const [, salt, hashHex] = parts;
  try {
    const derived = crypto.scryptSync(plain, salt, KEY_LEN);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return { ok: false, needsRehash: false };
    const ok = crypto.timingSafeEqual(derived, expected);
    return { ok, needsRehash: false };
  } catch {
    return { ok: false, needsRehash: false };
  }
}