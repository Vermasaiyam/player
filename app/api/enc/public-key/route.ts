import { NextResponse } from 'next/server';
import { hasPersistentRsaKeys, publicKeyBase64 } from '@/lib/serverCrypto';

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
  return NextResponse.json(
    { publicKey: publicKeyBase64(), stable: hasPersistentRsaKeys() },
    {
      headers: {
        'Cache-Control': hasPersistentRsaKeys()
          ? 'public, max-age=3600, stale-while-revalidate=86400'
          : 'private, no-store',
      },
    },
  );
}
