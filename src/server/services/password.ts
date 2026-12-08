import crypto from 'node:crypto';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      KEY_LEN,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P },
      (err, buf) => (err ? reject(err) : resolve(buf))
    );
  });
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, hexKey] = parts;
  const keyBuf = Buffer.from(hexKey, 'hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      keyBuf.length,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P },
      (err, buf) => (err ? reject(err) : resolve(buf))
    );
  });
  if (derived.length !== keyBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashSessionToken(rawToken: string): string {
  const secret = process.env.SESSION_SECRET || 'campusone-dev-hmac-fallback';
  return crypto.createHmac('sha256', secret).update(rawToken).digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}
