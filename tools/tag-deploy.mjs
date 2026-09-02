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
import { parseDeployMeta, planTag } from '../lib/deployMeta.ts';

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

/**
 * Resolve the live short SHA to a full commit hash. Doubles as the check that
 * the commit is in this clone at all — a tag pointing at a commit nobody else
 * has is worthless.
 */
let liveCommit;
try {
  liveCommit = git('rev-parse', `${sha}^{commit}`);
} catch {
  die(`the live commit ${sha} is not in this clone — run \`git fetch\` and retry`);
}

const subject = git('log', '-1', '--format=%s', liveCommit);

/**
 * `^{commit}` IS LOAD-BEARING. `git rev-parse` on an ANNOTATED tag returns the
 * tag object's own hash, not the commit it points at — so comparing that to the
 * live commit never matches, and a deploy that was already correctly tagged
 * failed CI claiming a conflict with itself.
 */
const existingCommit = git('tag', '--list', tag)
  ? git('rev-parse', `${tag}^{commit}`)
  : null;

const plan = planTag({ tag, sha, liveCommit, existingCommit });

if (plan.verb === 'already') {
  console.log(`✓ already tagged: ${plan.tag} → ${sha}  ${subject}`);
  process.exit(0);
}

// A disambiguated name can itself be taken if this reruns after a clash.
if (plan.tag !== tag && git('tag', '--list', plan.tag)) {
  const already = git('rev-parse', `${plan.tag}^{commit}`);
  if (already === liveCommit) {
    console.log(`✓ already tagged: ${plan.tag} → ${sha}  ${subject}`);
    process.exit(0);
  }
  die(`${plan.tag} exists and points somewhere else — tag ${sha} by hand`);
}

if (plan.tag !== tag) {
  console.log(`! ${tag} is taken by another commit — two builds inside one minute`);
  console.log(`  using ${plan.tag} instead, rather than moving a tag or giving up`);
}

git(
  'tag',
  '-a',
  plan.tag,
  liveCommit,
  '-m',
  `Production deploy: ${tag} (IST)\n\nRead from ${SITE}, which reported this stamp and commit.\n${sha} ${subject}`,
);
git('push', 'origin', plan.tag);

console.log(`✓ tagged ${plan.tag} → ${sha}  ${subject}`);
console.log('  pushed to origin');
