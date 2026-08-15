import { NextResponse } from 'next/server';
import { hasPersistentRsaKeys, publicKeyBase64, rsaKeyProblem } from '@/lib/serverCrypto';

/**
 * The RSA public key the browser wraps its AES session key with (SPKI DER,
 * base64). Public by definition — it can only encrypt.
 *
 * Not cacheable when the pair is ephemeral: each instance has its own, and a
 * cached key from instance A would produce ciphertext instance B cannot unwrap.
 */
export const runtime = 'nodejs';
/**
 * Must be resolved per request. This handler reads no request input, so Next
 * would otherwise prerender it at BUILD time and bake a build-time key into the
 * output — which the running server cannot decrypt with (every unwrap fails
 * with an OAEP decode error).
 */
export const dynamic = 'force-dynamic';

export async function GET() {
  /**
   * This route must not fail. Everything else routes through the key it serves,
   * so a 500 here takes the whole app down with it — which is exactly what a
   * malformed RSA_PRIVATE_KEY used to do. `publicKeyBase64()` now always has a
   * usable pair to export, and `note` says so out loud when the configured one
   * was rejected: visible in the network tab, no key material in it.
   */
  const problem = rsaKeyProblem();

  return NextResponse.json(
    {
      publicKey: publicKeyBase64(),
      stable: hasPersistentRsaKeys(),
      ...(problem ? { note: problem } : {}),
    },
    {
      headers: {
        'Cache-Control': hasPersistentRsaKeys()
          ? 'public, max-age=3600, stale-while-revalidate=86400'
          : 'private, no-store',
      },
    },
  );
}
