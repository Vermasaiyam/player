import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogueLanguage, marketFor } from './market.ts';

/**
 * Getting this wrong is not a small thing in either direction: a Bollywood
 * picker in Ohio, or — far worse — Taylor Swift as "Popular right now" for the
 * audience Mehfil actually has. The order of the signals is what protects the
 * second case, so that is what these check.
 */

const IST = 330;
const EST = -300;
const GMT = 0;

test('the clock decides where somebody is', () => {
  assert.equal(marketFor(IST, 'en-US'), 'in'); // India; the browser says en-US
  assert.equal(marketFor(EST, 'en-US'), 'global');
  assert.equal(marketFor(GMT, 'en-GB'), 'global');
  assert.equal(marketFor(240, 'en-GB'), 'in'); // Dubai
  assert.equal(marketFor(345, 'en'), 'in'); // Kathmandu
  assert.equal(marketFor(540, 'ja-JP'), 'global'); // Tokyo
});

test('an Indian-language device is Indian wherever it is', () => {
  // The whole point: somebody who reads Hindi does not want Global Pop first
  // because they happen to be in New Jersey.
  assert.equal(marketFor(EST, 'hi-IN'), 'in');
  assert.equal(marketFor(EST, 'ta'), 'in');
  assert.equal(marketFor(-480, 'pa-Guru-IN'), 'in');
});

test('an en-GB browser in India is not British', () => {
  // Most browsers in India report en-US or en-GB. Reading the region literally
  // would have moved the entire home audience onto the global shelves.
  assert.equal(marketFor(IST, 'en-GB'), 'in');
});

test('the region only speaks when there is no clock', () => {
  assert.equal(marketFor(null, 'en-IN'), 'in');
  assert.equal(marketFor(null, 'en-AE'), 'in');
  assert.equal(marketFor(null, 'en-US'), 'global');
  assert.equal(marketFor(null, 'sr-Latn'), 'in'); // a script is not a place
});

test('knowing nothing leaves Mehfil exactly as it was', () => {
  assert.equal(marketFor(null, null), 'in');
  assert.equal(marketFor(NaN, ''), 'in');
});

test('each market has one catalogue language for the chart', () => {
  // One, not a list: a chart mixed out of five languages is nobody's chart.
  assert.equal(catalogueLanguage('in'), 'hindi');
  assert.equal(catalogueLanguage('global'), 'english');
});
