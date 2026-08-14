/**
 * Browser side of the response-encryption scheme (mirrors the other repos'
 * `responseCipher`). It:
 *   1. Generates a random 32-byte AES-256 session key once per tab.
 *   2. Wraps it with the server RSA public key (RSA-OAEP / SHA-256, from
 *      `GET /api/enc/public-key`) → the cached `X-Enc-Key` header value.
 *   3. Decrypts `{ encrypted, payload }` bodies (payload = iv‖ct‖tag, base64).
 *
 * Fails soft everywhere: without Web Crypto (or if the key fetch fails) it
 * returns null, the caller sends no header, and the server decides whether to
 * answer in plaintext or refuse.
 */

const KEY_URL = '/api/enc/public-key';
const IV_LENGTH = 12;

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes: ArrayBuffer): string {
  const arr = new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin);
}

function subtle(): SubtleCrypto | null {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  return crypto.subtle;
}

// Per-tab session state.
let aesRaw: Uint8Array | null = null;
let aesKeyPromise: Promise<CryptoKey> | null = null;
let wrappedHeader: Promise<string | null> | null = null;

function getAesRaw(): Uint8Array {
  if (!aesRaw) {
    aesRaw = new Uint8Array(32);
    crypto.getRandomValues(aesRaw);
  }
  return aesRaw;
}

function getAesKey(): Promise<CryptoKey> {
  if (!aesKeyPromise) {
    const s = subtle();
    if (!s) return Promise.reject(new Error('no subtle crypto'));
    aesKeyPromise = s.importKey('raw', getAesRaw() as BufferSource, { name: 'AES-GCM' }, false, [
      'decrypt',
    ]);
  }
  return aesKeyPromise;
}

/** The `X-Enc-Key` header value (RSA-wrapped AES key), or null if unavailable. */
export function getEncKeyHeader(): Promise<string | null> {
  if (!wrappedHeader) {
    wrappedHeader = (async () => {
      const s = subtle();
      if (!s) return null;
      try {
        const res = await fetch(KEY_URL);
        if (!res.ok) return null;
        const { publicKey } = (await res.json()) as { publicKey?: string };
        if (!publicKey) return null;
        const pub = await s.importKey(
          'spki',
          base64ToBytes(publicKey) as BufferSource,
          { name: 'RSA-OAEP', hash: 'SHA-256' },
          false,
          ['encrypt'],
        );
        return bytesToBase64(await s.encrypt({ name: 'RSA-OAEP' }, pub, getAesRaw() as BufferSource));
      } catch {
        return null;
      }
    })();
  }
  return wrappedHeader;
}

/** Decrypts a parsed body in place if it is an `{ encrypted, payload }` envelope. */
export async function maybeDecryptBody<T>(body: T): Promise<T> {
  const env = body as { encrypted?: unknown; payload?: unknown };
  if (!env || typeof env !== 'object' || env.encrypted !== true) return body;
  if (typeof env.payload !== 'string') return body;

  const s = subtle();
  if (!s) return body;
  try {
    const bytes = base64ToBytes(env.payload);
    if (bytes.length <= IV_LENGTH) return body;
    const plain = await s.decrypt(
      { name: 'AES-GCM', iv: bytes.slice(0, IV_LENGTH) as BufferSource },
      await getAesKey(),
      bytes.slice(IV_LENGTH) as BufferSource, // Web Crypto expects ct‖tag
    );
    return JSON.parse(new TextDecoder().decode(plain)) as T;
  } catch {
    return body;
  }
}

/**
 * `fetch` for our own API: attaches `X-Enc-Key` and transparently decrypts the
 * envelope, so callers keep writing `(await apiFetch(url)).json()`-shaped code.
 *
 * Never throws. Every caller here is enriching the UI — titles, lyrics, a match
 * for a Spotify track — so "no answer" has to be an ordinary return value, not
 * an exception that takes playback down with it. Offline is the common case and
 * the app keeps playing what it already has.
 *
 * Retries once, and only where retrying is the correct response: a rate limit
 * or a temporarily unavailable upstream. A 4xx is our own bug and repeating it
 * just doubles the load.
 */
export async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T | null> {
  const encKey = await getEncKeyHeader();
  const headers = new Headers(init.headers);
  if (encKey) headers.set('X-Enc-Key', encKey);

  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, { ...init, headers });
    } catch {
      return null; // offline, aborted, DNS — all the same to the caller
    }

    if (res.ok) {
      try {
        return await maybeDecryptBody((await res.json()) as T);
      } catch {
        return null; // truncated or non-JSON body
      }
    }

    const worthRetrying = res.status === 429 || res.status === 503;
    if (!worthRetrying || attempt === 1) return null;

    // Honour Retry-After when the server sent one, but never stall the UI on
    // it — past a few seconds, going without is better than waiting.
    const after = Number(res.headers.get('Retry-After'));
    const waitMs = Math.min(4000, Number.isFinite(after) && after > 0 ? after * 1000 : 1200);
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }

  return null;
}
