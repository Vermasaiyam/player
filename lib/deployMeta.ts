/**
 * Reading the deploy stamp back off the live site.
 *
 * The site carries `<meta name="mehfil-deploy" content="prod-… <sha>">`, written
 * at build time from Vercel's own environment. This parses it, and it is a
 * separate pure function purely so it can be tested — `tools/tag-deploy.mjs`
 * creates a git tag from whatever comes out, and a regex that silently matches
 * the wrong thing would put the tag on the wrong commit.
 *
 * NO IMPORTS: `npm test` runs this file type-stripped under `node --test`.
 */

export type DeployMeta = { tag: string; sha: string };

/**
 * The stamp and commit from a page's HTML, or null if the page carries none —
 * which is what a local build looks like, and is not an error.
 *
 * Deliberately strict about both halves: the tag must be the `prod-` shape
 * `next.config.js` produces, and the SHA a short hex. Anything else is more
 * likely a changed page than a new format, and a wrong tag is worse than none.
 */
export function parseDeployMeta(html: string): DeployMeta | null {
  const meta = /<meta\s+name="mehfil-deploy"\s+content="([^"]*)"/i.exec(html);
  if (!meta) return null;

  const [tag, sha] = meta[1].trim().split(/\s+/);
  if (!/^prod-\d{4}-\d{2}-\d{2}-\d{4}$/.test(tag ?? '')) return null;
  if (!/^[0-9a-f]{7,40}$/.test(sha ?? '')) return null;

  return { tag, sha };
}

/** What to do about a tag name that may already be taken. */
export type TagPlan = { verb: 'create' | 'already'; tag: string };

/**
 * Decide the tag to create for a live deploy.
 *
 * `existingCommit` is the commit the wanted name ALREADY points at, or null if
 * the name is free. It must be a peeled commit hash: `git rev-parse <tag>` on an
 * annotated tag returns the tag OBJECT's hash, which is not the commit and never
 * matches — that mistake failed a deploy that was in fact correctly tagged.
 *
 * The stamp only has minute resolution, so two builds inside one minute really
 * can want the same name. That is not a reason to leave a live deploy untagged
 * and go red: the second one gets the commit appended, which is unique by
 * construction. An existing tag is never moved — a tag that quietly changes
 * meaning is worse than an ugly one.
 */
export function planTag(o: {
  tag: string;
  sha: string;
  liveCommit: string;
  existingCommit: string | null;
}): TagPlan {
  if (!o.existingCommit) return { verb: 'create', tag: o.tag };
  if (o.existingCommit === o.liveCommit) return { verb: 'already', tag: o.tag };
  return { verb: 'create', tag: `${o.tag}-${o.sha}` };
}
