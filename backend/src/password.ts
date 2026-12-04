import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const dummy = '0'.repeat(32) + ':' + '0'.repeat(128);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const key = (await derive(password, salt, 64)) as Buffer;
  return `${salt}:${key.toString('hex')}`;
}

export async function verifyPassword(password: string, stored = dummy): Promise<boolean> {
  const [salt, encoded] = stored.split(':');
  const expected = Buffer.from(encoded, 'hex');
  const key = (await derive(password, salt, 64)) as Buffer;
  return timingSafeEqual(key, expected);
}

