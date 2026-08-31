/**
 * Put a git tag on the commit that is actually live.
 *
 * Run it after a production deploy:
 *
 *     npm run tag-deploy
 *
 * WHY IT READS THE SITE INSTEAD OF TAGGING HEAD: auto-deploy is off, so the
 * deployed commit is whichever one was chosen in the Vercel dashboard — not
 * necessarily the tip of `main`, and definitely not the tip by the time anyone
 * gets round to tagging. Tagging HEAD would put the tag on the wrong commit and
 * look right, which is the worst way for this to fail. So the live page is the
 * source of truth: it carries the stamp and the SHA it was built from.
 *
 * Safe to run twice: an existing tag is reported and left alone.
 */

import { execFileSync } from 'node:child_process';
import { parseDeployMeta } from '../lib/deployMeta.ts';

const SITE = process.argv[2] ?? process.env.SITE_URL ?? 'https://mehfilmusic.vercel.app';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

function die(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

const res = await fetch(SITE, { headers: { 'cache-control': 'no-cache' } }).catch((e) => {
  die(`could not reach ${SITE} — ${e.message}`);
});
if (!res.ok) die(`${SITE} answered ${res.status}`);

const meta = parseDeployMeta(await res.text());
if (!meta) {
  die(
    `${SITE} carries no deploy stamp.\n` +
      '  Either it has not been redeployed since the stamp was added, or the\n' +
      '  meta tag in app/layout.tsx changed shape. Redeploy and try again.',
  );
}

const { tag, sha } = meta;

// The tag is worthless if it points at a commit nobody else has.
try {
  git('cat-file', '-e', `${sha}^{commit}`);
} catch {
  die(`the live commit ${sha} is not in this clone — run \`git fetch\` and retry`);
}

const subject = git('log', '-1', '--format=%s', sha);

const existing = git('tag', '--list', tag);
if (existing) {
  const at = git('rev-parse', '--short', tag);
  console.log(
    at.startsWith(sha) || sha.startsWith(at)
      ? `✓ already tagged: ${tag} → ${sha}  ${subject}`
      : `✗ ${tag} already exists but points at ${at}, not the live ${sha}`,
  );
  process.exit(at.startsWith(sha) || sha.startsWith(at) ? 0 : 1);
}

git(
  'tag',
  '-a',
  tag,
  sha,
  '-m',
  `Production deploy: ${tag} (IST)\n\nRead from ${SITE}, which reported this stamp and commit.\n${sha} ${subject}`,
);
git('push', 'origin', tag);

console.log(`✓ tagged ${tag} → ${sha}  ${subject}`);
console.log('  pushed to origin');
