import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const MAX_PENDING_HASHES = 16;
let pendingHashes = 0;

async function deriveKey(password: string, salt: string): Promise<Buffer> {
  if (pendingHashes >= MAX_PENDING_HASHES) throw Object.assign(new Error('Password service is busy'), { statusCode: 503 });
  pendingHashes++;
  try { return await derive(password, salt, 64) as Buffer; }
  finally { pendingHashes--; }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const key = await deriveKey(password, salt);
  return `${salt}:${key.toString('hex')}`;
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!/^[a-f0-9]{32}:[a-f0-9]{128}$/i.test(hash)) return false;
  const [salt, hex] = hash.split(':');
  const key = await deriveKey(password, salt);
  const expected = Buffer.from(hex, 'hex');
  return key.length === expected.length && timingSafeEqual(key, expected);
}
