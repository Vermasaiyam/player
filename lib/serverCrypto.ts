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

/**
 * Why an unusable key must not be treated as a configured one.
 *
 * Strict enforcement arms itself as soon as a stable pair is CONFIGURED. If
 * "configured" only meant "the variable is non-empty", a key Node cannot parse
 * armed the gate and then failed to serve the public key — so the browser had
 * nothing to encrypt with, and every route answered 400 ENCRYPTION_REQUIRED.
 * That is a total outage of a music player caused by a paste error, which is
 * not a trade anyone would choose.
 *
 * So the pair is parsed ONCE, up front, and only counts if it actually works.
 */
let keyProblem: string | null = null;

function usableEnvPair(): Pair | null {
  if (!envPrivate && !envPublic) return null;
  if (!envPrivate || !envPublic) {
    keyProblem = `Only ${envPrivate ? 'RSA_PRIVATE_KEY' : 'RSA_PUBLIC_KEY'} is set — both are needed.`;
    return null;
  }

  let pair: Pair;
  try {
    pair = {
      privateKey: crypto.createPrivateKey(envPrivate),
      publicKey: crypto.createPublicKey(envPublic),
    };
  } catch (error) {
    keyProblem = explainKeyFailure(error);
    return null;
  }

  /**
   * A round trip, because two VALID keys from two DIFFERENT pairs parse
   * perfectly and then fail on every unwrap — a far more confusing outage than
   * a malformed key, and one that only shows up under real traffic.
   */
  try {
    const probe = Buffer.from('mehfil');
    const wrapped = crypto.publicEncrypt(
      { key: pair.publicKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
      probe,
    );
    const back = crypto.privateDecrypt(
      { key: pair.privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
      wrapped,
    );
    if (!back.equals(probe)) throw new Error('mismatch');
  } catch {
    keyProblem =
      'RSA_PUBLIC_KEY is not the public half of RSA_PRIVATE_KEY. Regenerate the public key from ' +
      'the private one: openssl rsa -in private.pem -pubout -out public.pem';
    return null;
  }

  return pair;
}

/** Turns a parse failure into something that names the actual mistake. */
function explainKeyFailure(error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error);

  if (/OPENSSH/i.test(envPrivate) || /^ssh-rsa/.test(envPublic)) {
    return (
      'The keys are in OpenSSH format (ssh-keygen). Node cannot read those. Generate a PEM pair: ' +
      'openssl genrsa -out private.pem 2048 && openssl rsa -in private.pem -pubout -out public.pem'
    );
  }
  if (!/-----BEGIN/.test(envPrivate) || !/-----BEGIN/.test(envPublic)) {
    return (
      'The value does not look like a PEM — paste the whole file including the ' +
      '-----BEGIN----- and -----END----- lines.'
    );
  }
  if (!envPrivate.includes('\n')) {
    return (
      'The PEM is on a single line with no line breaks. Paste it with real newlines, or with ' +
      'the line breaks escaped as \\n.'
    );
  }
  return `Could not read the RSA pair: ${detail}`;
}

/** Set only when a configured pair had to be rejected. Never contains key material. */
export function rsaKeyProblem(): string | null {
  return keyProblem;
}

const envPair: Pair | null = usableEnvPair();

if (keyProblem) {
  // Loud, once, at module load: this is a misconfiguration the operator has to
  // fix, and it silently changes the security posture of every route.
  console.error(`[serverCrypto] Ignoring the configured RSA pair. ${keyProblem}`);
}

export function hasPersistentRsaKeys(): boolean {
  return envPair !== null;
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
  // Falls back to a throwaway pair when the configured one is unusable, so the
  // app degrades to plaintext instead of refusing to serve anything at all.
  globalForKeys.__mehfilRsaPair = envPair ?? ephemeralPair();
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
