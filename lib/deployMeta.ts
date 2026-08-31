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
