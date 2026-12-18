// Freshness and matching rules for the public site. Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../signals.js');

const rules = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'freshness-rules.json'), 'utf8'));
const NOW = new Date('2026-12-18T22:00:00Z');
const ww = (extra) => ({
  source_kind: 'wastewater_surveillance',
  catchment: 'Cork City',
  county: 'Cork',
  result_category: 'Positive',
  published_at: '2026-10-02T00:00:00Z',
  sample_date: '2026-09-14',
  ...extra,
});

test('wastewater is judged by sample date, not publication date', () => {
  const f = S.freshness(ww({ published_at: '2026-12-17T00:00:00Z' }), rules, NOW);
  assert.equal(f.field, 'sample_date');
  assert.equal(f.state, 'stale');
});

test('the September Cork sample is stale and cannot be current', () => {
  const f = S.freshness(ww(), rules, NOW);
  assert.equal(f.state, 'stale');
  assert.ok(f.ageDays > 90);
  assert.equal(S.isCurrent(ww(), rules, NOW), false);
});

test('a sample inside 21 days is current, just past it is stale', () => {
  assert.equal(S.freshness(ww({ sample_date: '2026-12-01' }), rules, NOW).state, 'current');
  assert.equal(S.freshness(ww({ sample_date: '2026-11-26' }), rules, NOW).state, 'stale');
});

test('very old or undated items are hidden', () => {
  assert.equal(S.freshness(ww({ sample_date: '2026-06-01' }), rules, NOW).state, 'hidden');
  assert.equal(S.freshness({ source_kind: 'global_outbreak' }, rules, NOW).state, 'hidden');
});

test('national reports use publication date and their own limits', () => {
  const item = { source_kind: 'national_surveillance', published_at: '2026-12-17T00:00:00Z' };
  assert.equal(S.freshness(item, rules, NOW).state, 'current');
  assert.equal(S.freshness({ ...item, published_at: '2026-11-01T00:00:00Z' }, rules, NOW).state, 'stale');
  assert.equal(S.freshness({ ...item, published_at: '2026-09-01T00:00:00Z' }, rules, NOW).state, 'hidden');
});

test('built-in default rules match the shared rules file for wastewater', () => {
  assert.deepEqual(S.DEFAULT_RULES.signals.wastewater_surveillance, rules.signals.wastewater_surveillance);
});

const cork = { countryCode: 'IE', place: 'Cork, County Cork, Ireland', county: 'Cork', coords: null, radiusKm: 5 };

test('wastewater matching: named catchment, county, distance, none', () => {
  assert.equal(S.wastewaterMatch(ww(), cork), 4);
  assert.equal(S.wastewaterMatch(ww({ catchment: 'Ballincollig' }), cork), 3);
  assert.equal(S.wastewaterMatch(ww({ catchment: 'Athlone', county: 'Westmeath' }), cork), 0);
  const near = ww({ catchment: 'Carrigtwohill', latitude: 51.91, longitude: -8.26, coordinate_precision: 'place geocoder' });
  const here = { ...cork, place: 'Midleton', county: 'Kerry', coords: { latitude: 51.915, longitude: -8.22 } };
  assert.equal(S.wastewaterMatch(near, here), 5);
  assert.equal(S.wastewaterMatch(near, { ...here, radiusKm: 2 }), 0);
});

test('wastewater never matches outside Ireland', () => {
  assert.equal(S.wastewaterMatch(ww(), { ...cork, countryCode: 'GB' }), 0);
});

test('warnings match the user county by name, not by substring', () => {
  const w = { area: 'Waterford, Wexford', areas: ['Waterford', 'Wexford'] };
  assert.equal(S.warningCoversCounty(w, 'Wexford'), true);
  assert.equal(S.warningCoversCounty(w, 'County Waterford'), true);
  assert.equal(S.warningCoversCounty(w, 'Cork'), false);
  assert.equal(S.warningCoversCounty({ area: 'Ireland', areas: ['Ireland'] }, 'Cork'), true);
  assert.equal(S.warningCoversCounty({ area: 'All coasts of Ireland and on the Irish Sea' }, 'Cork'), false);
});

test('expired warnings are not active', () => {
  assert.equal(S.warningActive({ expires: '2026-12-18T23:00:00Z' }, NOW), true);
  assert.equal(S.warningActive({ expires: '2026-12-18T21:00:00Z' }, NOW), false);
});

test('age wording', () => {
  assert.equal(S.describeAge(0.5), 'today');
  assert.equal(S.describeAge(5.2), '5 days old');
  assert.equal(S.describeAge(95), '13 weeks old');
});
