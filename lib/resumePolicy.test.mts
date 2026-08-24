import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  shouldResume,
  RESUME_STREAK_MAX,
  FAILED_RESUMES_MAX,
  BACKGROUND_PAUSE_MS,
} from './resumePolicy.ts';

const base = { outside: false, msSinceHidden: 0, failedResumes: 0, streak: 0 };

test('the listener pressing pause is never undone', () => {
  assert.equal(shouldResume({ ...base, outside: true }), false);
});

test('a screen lock still keeps the music going', () => {
  // The pause arrives with the backgrounding, which is what we fight for.
  assert.equal(shouldResume({ ...base, msSinceHidden: 200 }), true);
});

test('a pause long after the page went away is something taking the sound', () => {
  // A call connecting, or a video tapped in another app. Leave it alone.
  assert.equal(
    shouldResume({ ...base, msSinceHidden: BACKGROUND_PAUSE_MS + 1 }),
    false,
  );
});

test('in front, a pause still resumes — the media-key window', () => {
  assert.equal(shouldResume({ ...base, msSinceHidden: 0 }), true);
});

test('attempts that produce no sound stop the fight', () => {
  assert.equal(shouldResume({ ...base, failedResumes: FAILED_RESUMES_MAX - 1 }), true);
  assert.equal(shouldResume({ ...base, failedResumes: FAILED_RESUMES_MAX }), false);
});

test('the per-episode cap still holds', () => {
  assert.equal(shouldResume({ ...base, streak: RESUME_STREAK_MAX - 1 }), true);
  assert.equal(shouldResume({ ...base, streak: RESUME_STREAK_MAX }), false);
});
