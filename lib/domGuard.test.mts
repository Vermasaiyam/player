import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDomGuard } from './domGuard.ts';

/** A stand-in for Node.prototype that throws exactly like the browser does. */
function fakeProto() {
  const calls: string[] = [];
  return {
    calls,
    removeChild(child: unknown) {
      calls.push('remove');
      if ((child as { parentNode?: unknown }).parentNode !== this) throw new Error('NotFoundError');
      return child;
    },
    insertBefore(node: unknown, ref: unknown) {
      calls.push(`insert:${ref === null ? 'null' : 'ref'}`);
      if (ref && (ref as { parentNode?: unknown }).parentNode !== this) throw new Error('NotFoundError');
      return node;
    },
  };
}

test('removing a node that already left is quiet, not a crash', () => {
  const p = fakeProto();
  installDomGuard(p);
  const parent = Object.create(p);
  const stranger = { parentNode: {} };
  assert.equal(p.removeChild.call(parent, stranger), stranger);
  assert.deepEqual(p.calls, [], 'the real method is not even reached');
});

test('a real child is still removed by the real method', () => {
  const p = fakeProto();
  installDomGuard(p);
  const parent = Object.create(p);
  const child = { parentNode: parent };
  assert.equal(p.removeChild.call(parent, child), child);
  assert.deepEqual(p.calls, ['remove']);
});

test('a reference node that moved falls back to appending', () => {
  const p = fakeProto();
  installDomGuard(p);
  const parent = Object.create(p);
  p.insertBefore.call(parent, { id: 'n' }, { parentNode: {} });
  assert.deepEqual(p.calls, ['insert:null']);
  p.insertBefore.call(parent, { id: 'n' }, { parentNode: parent });
  assert.deepEqual(p.calls, ['insert:null', 'insert:ref']);
});
