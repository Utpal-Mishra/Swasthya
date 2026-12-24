// Connected briefing and weather explorer helpers. Run with: node --test tests/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../briefing.js');
const W = require('../weather.js');

const NOW = new Date('2026-12-21T12:00:00Z');
const item = (extra) => ({ source: 'WHO', source_kind: 'global_outbreak', countries: [], regions: [], importance: 'high', ...extra });

test('topics come from the title first, specific before broad', () => {
  assert.equal(B.topicFor(item({ title: 'Middle East respiratory syndrome (MERS) - China' })).id, 'mers');
  assert.equal(B.topicFor(item({ title: 'Influenza A(H5N1) - United States of America' })).id, 'avian-flu');
  assert.equal(B.topicFor(item({ title: 'Integrated Respiratory Virus Bulletin Week 50 2026' })).id, 'respiratory');
  assert.equal(B.topicFor(item({ title: 'SARS-CoV-2 wastewater · Cork City' })).id, 'respiratory');
  assert.equal(B.topicFor(item({ title: 'HIV, mpox & STI trends in Ireland Report' })).id, 'mpox-sti');
  assert.equal(B.topicFor(item({ title: 'Something unrelated' })).id, 'other');
});

test('scope reaches from local to world', () => {
  assert.equal(B.scopeFor(item({ countries: ['IE'] }), true), 'local');
  assert.equal(B.scopeFor(item({ countries: ['IE'] })), 'ireland');
  assert.equal(B.scopeFor(item({ countries: ['DE'] })), 'europe');
  assert.equal(B.scopeFor(item({ countries: [], regions: ['EU_EEA'] })), 'europe');
  assert.equal(B.scopeFor(item({ countries: ['CD'], regions: ['EU_EEA'] })), 'world');
  assert.equal(B.scopeFor(item({ countries: ['CN'] })), 'world');
});

test('threads join reports on one topic and connect the Irish report', () => {
  const items = [
    item({ title: 'Mpox clade Ia, Germany', countries: ['DE'], published_at: '2026-12-18T00:00:00Z' }),
    item({ source: 'HPSC', source_kind: 'national_surveillance', importance: 'info', title: 'HIV, mpox & STI trends in Ireland Report', countries: ['IE'], published_at: '2026-12-08T00:00:00Z' }),
    item({ title: 'Ebola disease - DRC', countries: ['CD'], published_at: '2026-12-18T00:00:00Z' }),
  ];
  const threads = B.buildThreads(items, { now: NOW });
  const mpox = threads.find((t) => t.id === 'mpox-sti');
  assert.equal(mpox.updates, 2);
  assert.equal(mpox.scope, 'ireland');
  assert.equal(mpox.lead.item.title, 'Mpox clade Ia, Germany');
  assert.ok(mpox.connections.some((c) => c.kind === 'ireland'));
  assert.deepEqual(mpox.sources.sort(), ['HPSC', 'WHO']);
  // The thread that reaches Ireland ranks above the one that does not.
  assert.equal(threads[0].id, 'mpox-sti');
});

test('stale items never set a thread scope or make it current', () => {
  const items = [
    item({ source: 'HPSC', source_kind: 'wastewater_surveillance', title: 'SARS-CoV-2 wastewater · Cork City', countries: ['IE'], sample_date: '2026-09-14' }),
    item({ source: 'HPSC', source_kind: 'national_surveillance', title: 'SARI Surveillance Report, Week 50 2026', countries: ['IE'], published_at: '2026-12-17T00:00:00Z' }),
  ];
  const threads = B.buildThreads(items, {
    now: NOW,
    isCurrent: (i) => i.source_kind !== 'wastewater_surveillance',
    isLocal: (i) => i.source_kind === 'wastewater_surveillance',
  });
  assert.equal(threads.length, 1);
  assert.equal(threads[0].scope, 'ireland');
  assert.equal(threads[0].lead.item.title, 'SARI Surveillance Report, Week 50 2026');
  assert.ok(threads[0].connections.some((c) => c.kind === 'local' && !c.entry.current));
});

test('compass, bands and pressure trend', () => {
  assert.equal(W.compass(0), 'N');
  assert.equal(W.compass(225), 'SW');
  assert.equal(W.compass(359), 'N');
  assert.equal(W.compass(null), '—');
  assert.equal(W.uvBand(7), 'High');
  assert.equal(W.pollenBand(null), 'Not in season');
  assert.equal(W.aqiBand(55), 'Moderate');
  assert.equal(W.pressureTrend([1010, 1008, 1005, 1002], 3).label, 'Falling fast');
  assert.equal(W.pressureTrend([1010, 1010, 1011, 1011], 3).label, 'Steady');
  assert.equal(W.pressureTrend([1010], 0).delta, null);
});

test('outlook summarises the next hours from the current index', () => {
  const hourly = {
    time: ['2026-12-21T00:00', '2026-12-21T01:00', '2026-12-21T02:00', '2026-12-21T03:00'],
    temperature_2m: [20, 5, 7, 6],
    precipitation: [9, 1, 0.5, 0],
    wind_gusts_10m: [90, 40, 70, 30],
  };
  const o = W.outlook(hourly, 1, 3);
  assert.equal(o.min, 5);
  assert.equal(o.max, 7);
  assert.equal(o.rainTotal, 1.5);
  assert.equal(o.maxGust, 70);
  assert.equal(o.maxGustTime, '2026-12-21T02:00');
});

test('health notes stay practical and never empty for known layers', () => {
  assert.match(W.healthNote('wind', { wind_gusts_10m: 85 }), /Damaging gusts/);
  assert.match(W.healthNote('pressure', { trend: { label: 'Falling fast' } }), /unsettled/);
  assert.match(W.healthNote('pollen', { grass_pollen: null }), /not being forecast/);
  for (const l of W.LAYERS) assert.ok(W.healthNote(l.id, { trend: {} }) !== undefined);
});

test('next scheduled check follows the workflow cron', () => {
  const now = new Date('2026-12-21T12:30:00Z');
  assert.equal(W.nextRun(7, 1, now).toISOString(), '2026-12-21T13:07:00.000Z');
  assert.equal(W.nextRun(17, 6, now).toISOString(), '2026-12-21T18:17:00.000Z');
  assert.equal(W.nextRun(17, 6, new Date('2026-12-21T12:10:00Z')).toISOString(), '2026-12-21T12:17:00.000Z');
});

test('colours stay on the ramp', () => {
  const t = W.LAYERS[0];
  assert.equal(W.colourFor(t, -50), t.colours[0]);
  assert.equal(W.colourFor(t, 100), t.colours[t.colours.length - 1]);
  assert.match(W.colourFor(t, 10), /^#[0-9a-f]{6}$/);
});

// A small synthetic day: dry, calm morning; wet, gusty afternoon; freezing night after rain.
function day() {
  const h = { time: [], is_day: [], precipitation_probability: [], precipitation: [], wind_gusts_10m: [], wind_speed_10m: [], apparent_temperature: [], temperature_2m: [], relative_humidity_2m: [], uv_index: [] };
  for (let i = 0; i < 30; i += 1) {
    const hr = i % 24;
    h.time.push(`2026-12-${21 + Math.floor(i / 24)}T${String(hr).padStart(2, '0')}:00`);
    h.is_day.push(hr >= 9 && hr <= 16 ? 1 : 0);
    const wet = hr >= 13 && hr <= 18;
    h.precipitation_probability.push(wet ? 80 : 10);
    h.precipitation.push(wet ? 2 : 0);
    h.wind_gusts_10m.push(wet ? 60 : 20);
    h.wind_speed_10m.push(12);
    h.temperature_2m.push(hr >= 20 || hr < 6 ? -1 : 6);
    h.apparent_temperature.push(hr >= 20 || hr < 6 ? -4 : 4);
    h.relative_humidity_2m.push(80);
    h.uv_index.push(0.4);
  }
  return h;
}

test('best outdoor windows are dry daylight hours, best first', () => {
  const w = W.bestWindows(day(), 8, 12);
  assert.ok(w.length >= 1);
  const hr = Number(w[0].start.slice(11, 13));
  assert.ok(hr >= 9 && hr <= 11, `expected morning window, got ${w[0].start}`);
  assert.ok(w.every((x) => Number(x.start.slice(11, 13)) < 13 || Number(x.start.slice(11, 13)) > 18 || x.score < w[0].score));
});

test('ice risk flags freezing after rain, and stays quiet when mild', () => {
  const ice = W.iceRisk(day(), 8, 24);
  assert.equal(ice.time, '2026-12-21T20:00');
  assert.equal(ice.reason, 'wet surfaces then freezing');
  const mild = day();
  mild.temperature_2m = mild.temperature_2m.map(() => 7);
  assert.equal(W.iceRisk(mild, 8, 24), null);
});

test('commute check rates the wet evening as tricky', () => {
  const c = W.commutes(day(), 8);
  const evening = c.find((x) => x.label === 'Evening commute');
  assert.equal(evening.verdict, 'Tricky');
  assert.ok(evening.notes.some((n) => /rain/.test(n)));
});

test('what to bring swaps an umbrella for a jacket when it is gusty', () => {
  const items = W.whatToBring(day(), 8, { time: ['2026-12-21'], sunset: ['2026-12-21T16:24'] }).map((x) => x.label);
  assert.ok(items.includes('Waterproof jacket'));
  assert.ok(!items.includes('Umbrella'));
  assert.ok(items.includes('Something reflective after dark'));
});

test('washing dries only with enough dry, breezy daylight', () => {
  const d = W.dryingOutlook(day(), 9);
  assert.equal(d.verdict, 'Good');
  const wet = day();
  wet.precipitation = wet.precipitation.map(() => 1);
  assert.equal(W.dryingOutlook(wet, 9).verdict, 'Dry indoors');
});
