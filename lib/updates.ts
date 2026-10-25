import { firebaseEnabled } from '@/lib/firebase';
import { firestore } from '@/lib/sync';
import { parseUpdatePolicy, STANDARD_POLICY, type UpdatePolicy } from '@/lib/updatePolicy';

/**
 * Reading and writing `config/updates` — how hard the Android app pushes its
 * own updates.
 *
 * The website never acts on this document (it updates itself); it only edits
 * it, because the admin lives here. The app reads it on every launch.
 *
 * Both directions fail soft: a read that cannot happen gives the standard
 * policy, which is the app's built-in behaviour, and a write that cannot
 * happen says so rather than pretending. The rules allow the write only for
 * an `admin/{uid}`.
 *
 * The parsing and the bounds are in lib/updatePolicy.ts, which is pure and
 * tested, and has a twin in the app.
 */

export async function readUpdatePolicy(): Promise<UpdatePolicy> {
  if (!firebaseEnabled) return { ...STANDARD_POLICY };
  try {
    const { mod, db } = await firestore();
    const snap = await mod.getDoc(mod.doc(db, 'config', 'updates'));
    if (!snap.exists()) return { ...STANDARD_POLICY };
    return parseUpdatePolicy(snap.data());
  } catch {
    return { ...STANDARD_POLICY };
  }
}

export async function saveUpdatePolicy(policy: UpdatePolicy): Promise<boolean> {
  if (!firebaseEnabled) return false;
  try {
    const { mod, db } = await firestore();
    // Written field by field rather than spread, so a stray key on the object
    // can never reach the document — the rules would refuse the whole write.
    await mod.setDoc(mod.doc(db, 'config', 'updates'), {
      enabled: policy.enabled,
      majorWaits: policy.majorWaits,
      minorWaits: policy.minorWaits,
      patchWaits: policy.patchWaits,
    });
    return true;
  } catch {
    return false;
  }
}
