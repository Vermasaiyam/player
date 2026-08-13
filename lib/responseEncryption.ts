import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { hasPersistentRsaKeys, rsaDecryptToBuffer } from '@/lib/serverCrypto';

/**
 * End-to-end response encryption — the same hybrid scheme the backend and
 * nirmaanai use (`withEncryptedResponse`), reduced to what this app needs.
 *
 * HOW IT WORKS (hybrid RSA + AES-256-GCM):
 *   1. The browser generates a random 32-byte AES-256 session key once per tab,
 *      wraps it with our RSA public key (RSA-OAEP / SHA-256, served by
 *      `GET /api/enc/public-key`) and sends it as the `X-Enc-Key` header.
 *   2. We unwrap it with the private key and AES-256-GCM-encrypt the JSON body,
 *      returning `{ encrypted: true, payload }` where
 *      `payload = base64( iv(12) ‖ ciphertext ‖ gcmTag(16) )`.
 *
 * So a raw curl of a wrapped route never sees plaintext — it gets a 400
 * ENCRYPTION_REQUIRED once strict enforcement is armed.
 *
 * STRICT ENFORCEMENT is on by default and only actually arms when a STABLE RSA
 * pair is configured, because with an ephemeral per-instance pair a key wrapped
 * on one serverless instance cannot be unwrapped on another — there we fail OPEN
 * (and warn once) rather than lock the app out of its own queue titles.
 *
 * As in the other repos: this is confidentiality on the wire against casual
 * inspection and interception. The browser still ends up with the plaintext in
 * order to render it — it is not a secret FROM the end user.
 */

const ENC_HEADER = 'x-enc-key';
const IV_LENGTH = 12; // AES-GCM standard nonce

/** Unwraps the client's AES-256 key from `X-Enc-Key`; null if absent/invalid. */
export function getSessionKey(request: Request): Buffer | null {
  const wrapped = request.headers.get(ENC_HEADER);
  if (!wrapped) return null;
  try {
    const key = rsaDecryptToBuffer(wrapped);
    return key.length === 32 ? key : null; // AES-256 only
  } catch {
    return null;
  }
}

/** AES-256-GCM-encrypts `data` → `{ encrypted, payload }` (iv‖ct‖tag, base64). */
export function encryptPayload(
  aesKey: Buffer,
  data: unknown,
): { encrypted: true; payload: string } {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(data ?? null), 'utf8'),
    cipher.final(),
  ]);
  return {
    encrypted: true,
    payload: Buffer.concat([iv, ciphertext, cipher.getAuthTag()]).toString('base64'),
  };
}

let warnedEphemeral = false;

/** Whether a missing/invalid key is rejected, versus fail-open plaintext. */
export function strictEnforcementArmed(): boolean {
  if (process.env.RESPONSE_ENCRYPTION_STRICT === 'false') return false;

  if (!hasPersistentRsaKeys()) {
    if (!warnedEphemeral) {
      warnedEphemeral = true;
      console.warn(
        '[responseEncryption] Strict encryption is on by default but RSA_PRIVATE_KEY / ' +
          'RSA_PUBLIC_KEY are unset — falling back to fail-open (plaintext). Set a stable ' +
          'pair to arm enforcement.',
      );
    }
    return false;
  }
  return true;
}

type Handler = (request: Request) => Promise<Response> | Response;

/**
 * Wraps a route handler so its JSON response is encrypted to the caller's
 * `X-Enc-Key`:
 *
 *   export const GET = withEncryptedResponse(async (request) => { ... });
 */
export function withEncryptedResponse(handler: Handler): Handler {
  return async (request: Request) => {
    const aesKey = getSessionKey(request);

    if (!aesKey) {
      if (strictEnforcementArmed()) {
        // Plaintext by design, so the client can read the reason.
        return NextResponse.json(
          {
            success: false,
            code: 'ENCRYPTION_REQUIRED',
            message: 'This endpoint requires an encrypted client.',
          },
          { status: 400 },
        );
      }
      return handler(request);
    }

    const res = await handler(request);

    // Only transform JSON bodies; pass redirects/streams/etc. straight through.
    if (!(res.headers.get('content-type') ?? '').includes('application/json')) return res;

    let body: unknown;
    try {
      body = await res.json();
    } catch {
      return res;
    }

    const headers = new Headers(res.headers);
    headers.delete('content-length'); // body length changed
    headers.set('content-type', 'application/json');
    // An encrypted body is keyed to ONE tab's session key — a shared CDN copy
    // would be undecryptable garbage for everyone else.
    headers.set('cache-control', 'private, no-store');

    return new NextResponse(JSON.stringify(encryptPayload(aesKey, body)), {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  };
}
