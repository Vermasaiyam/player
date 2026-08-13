import crypto from 'crypto';
import fs from 'fs';
import os from 'os';

/**
 * Server RSA key pair used to unwrap per-tab AES session keys.
 *
 * A stable pair comes from the environment (`RSA_PRIVATE_KEY` / `RSA_PUBLIC_KEY`,
 * PEM, newlines may be escaped as \n). Without one we mint an EPHEMERAL pair per
 * instance so the scheme still works locally — but a key wrapped on one
 * serverless instance cannot be unwrapped on another, which is exactly why
 * strict enforcement stays disarmed until a stable pair is configured.
 */

const pem = (value: string | undefined) => value?.replace(/\\n/g, '\n').trim() || '';

const envPrivate = pem(process.env.RSA_PRIVATE_KEY);
const envPublic = pem(process.env.RSA_PUBLIC_KEY);

export function hasPersistentRsaKeys(): boolean {
  return Boolean(envPrivate && envPublic);
}

type Pair = { privateKey: crypto.KeyObject; publicKey: crypto.KeyObject };

const globalForKeys = globalThis as typeof globalThis & { __mehfilRsaPair?: Pair };

/**
 * The dev fallback pair is cached to a file in the OS temp dir.
 *
 * Every route is its own server bundle, and they do not reliably share a module
 * registry or even a process — an in-memory pair gives `/api/enc/public-key` and
 * `/api/meta` DIFFERENT keys, and every unwrap fails with an OAEP decode error.
 * A file is the one thing they demonstrably agree on. On a serverless host this
 * is per-instance (`/tmp`), which is exactly why strict enforcement stays
 * disarmed until a real pair is configured.
 */
function ephemeralPair(): Pair {
  const path = `${os.tmpdir()}/mehfil-dev-rsa.pem`;

  try {
    const pem = fs.readFileSync(path, 'utf8');
    const privateKey = crypto.createPrivateKey(pem);
    return { privateKey, publicKey: crypto.createPublicKey(privateKey) };
  } catch {
    /* first run on this machine, or an unreadable/corrupt cache */
  }

  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  try {
    fs.writeFileSync(path, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  } catch {
    /* read-only fs: fall back to per-bundle keys (strict is off anyway) */
  }
  return { privateKey, publicKey };
}

function keys(): Pair {
  if (globalForKeys.__mehfilRsaPair) return globalForKeys.__mehfilRsaPair;

  globalForKeys.__mehfilRsaPair = hasPersistentRsaKeys()
    ? {
        privateKey: crypto.createPrivateKey(envPrivate),
        publicKey: crypto.createPublicKey(envPublic),
      }
    : ephemeralPair();

  return globalForKeys.__mehfilRsaPair;
}

/** SPKI DER, base64 — what the browser imports as an RSA-OAEP public key. */
export function publicKeyBase64(): string {
  return keys().publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
}

/** Unwraps an RSA-OAEP(SHA-256) ciphertext (base64) back to raw bytes. */
export function rsaDecryptToBuffer(base64: string): Buffer {
  return crypto.privateDecrypt(
    {
      key: keys().privateKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    },
    Buffer.from(base64, 'base64'),
  );
}
