/**
 * REACT MEETS A DOM SOMEONE ELSE HAS CHANGED.
 *
 * `removeChild` throws NotFoundError when the node is no longer a child of the
 * parent React expects — and React's commit phase has no catch, so one throw
 * takes the WHOLE PAGE to the error boundary in the middle of a playlist.
 * Something outside the app moves nodes under it: Chrome's page translation
 * wraps text in <font>, and extensions rewrite the DOM. Reported 25 Nov from
 * Chrome 137 on Windows ("The node to be removed is not a child of this node").
 *
 * The widely used mitigation (facebook/react#11538): when the child is already
 * gone from this parent there is nothing left to remove, so say so quietly
 * instead of throwing. insertBefore gets the same treatment for its reference
 * node. Anything else still reaches the real method untouched.
 */
type Proto = {
  removeChild: (child: unknown) => unknown;
  insertBefore: (node: unknown, ref: unknown) => unknown;
};

let installed = false;

export function installDomGuard(proto?: Proto): void {
  const p = proto ?? (typeof Node !== 'undefined' ? (Node.prototype as unknown as Proto) : undefined);
  if (!p || (installed && !proto)) return;
  if (!proto) installed = true;

  const remove = p.removeChild;
  p.removeChild = function (this: { contains?: (n: unknown) => boolean }, child: unknown) {
    const c = child as { parentNode?: unknown } | null;
    if (c && c.parentNode !== this) return child; // already gone: nothing to remove
    return remove.call(this, child);
  };

  const insert = p.insertBefore;
  p.insertBefore = function (this: unknown, node: unknown, ref: unknown) {
    const r = ref as { parentNode?: unknown } | null;
    if (r && r.parentNode !== this) return insert.call(this, node, null); // reference moved: append
    return insert.call(this, node, ref);
  };
}
