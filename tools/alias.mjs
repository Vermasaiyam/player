/**
 * Makes `@/lib/x` resolvable to `lib/x.ts` under plain `node`.
 *
 * The app's own modules import each other through the `@/` path alias, which
 * Next understands and node does not — and node's ESM will not guess an
 * extension either. Both are one-line problems, and solving them here is what
 * lets a harness drive the REAL resolution pipeline instead of a copy of it
 * that can quietly drift.
 *
 * Dev tooling only; nothing here ships.
 */
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as resolvePath } from 'node:path';

const ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), '..');

/** First of `base`, `base.ts`, `base.tsx`, `base/index.ts` that is on disk. */
function withExtension(base) {
  for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
    if (existsSync(base + ext)) return pathToFileURL(base + ext).href;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    // `@/lib/x` — the path alias Next resolves from tsconfig.
    if (specifier.startsWith('@/')) {
      const url = withExtension(resolvePath(ROOT, specifier.slice(2)));
      if (url) return { url, shortCircuit: true };
    }
    // `./x` — a relative import written without its extension, which TypeScript
    // allows and node does not.
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const from = dirname(fileURLToPath(context.parentURL));
      const url = withExtension(resolvePath(from, specifier));
      if (url) return { url, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
