/* Swasthya · Ireland local public-health and environmental alerts.
   Depends on signals.js (window.SwasthyaSignals). */
const S = window.SwasthyaSignals;
const W = window.SwasthyaWeather;
const B = window.SwasthyaBriefing;

const $ = (id) => document.querySelector(`#${id}`);
const els = {
  location: $('location'),
  radius: $('radius'),
  radiusValue: $('radiusValue'),
  radiusMetric: $('radiusMetric'),
  areaMetric: $('areaMetric'),
  signalMetric: $('signalMetric'),
  checkedMetric: $('checkedMetric'),
  locationStatus: $('locationStatus'),
  coverageNote: $('coverageNote'),
  locateButton: $('locateButton'),
  liveToggle: $('liveToggle'),
  notificationToggle: $('notificationToggle'),
  notificationStatus: $('notificationStatus'),
  contextTitle: $('contextTitle'),
  contextSummary: $('contextSummary'),
  contextBadge: $('contextBadge'),
  contextFacts: $('contextFacts'),
  contextAction: $('contextAction'),
  contextProvenance: $('contextProvenance'),
  vicinityGrid: $('vicinityGrid'),
  alertGrid: $('alertGrid'),
  proximityBadge: $('proximityBadge'),
  supportLink: $('supportLink'),
  pharmacyLink: $('pharmacyLink'),
  healthcareLink: $('healthcareLink'),
  essentialsLink: $('essentialsLink'),
  indoorLink: $('indoorLink'),
  weatherWarningGrid: $('weatherWarningGrid'),
  weatherWarningMeta: $('weatherWarningMeta'),
  publicHealthGrid: $('publicHealthGrid'),
  publicHealthMeta: $('publicHealthMeta'),
  sourceHealthGrid: $('sourceHealthGrid'),
  sourceHealthMeta: $('sourceHealthMeta'),
  syncPill: $('syncPill'),
  syncText: $('syncText'),
  explorerMeta: $('explorerMeta'),
  layerChips: $('layerChips'),
  wxReadout: $('wxReadout'),
  wxChart: $('wxChart'),
  wxLegend: $('wxLegend'),
  timeChips: $('timeChips'),
  wxPlay: $('wxPlay'),
  hourSlider: $('hourSlider'),
  wxTiles: $('wxTiles'),
  wxTilesTitle: $('wxTilesTitle'),
  wxOutlook: $('wxOutlook'),
  planDay: $('planDay'),
  storyPlay: $('storyPlay'),
  storyPlayLabel: $('storyPlayLabel'),
  reachMap: $('reachMap'),
  storySpotlight: $('storySpotlight'),
  scopeChips: $('scopeChips'),
  threadList: $('threadList'),
};

const state = {
  coords: null,
  watchId: null,
  lastCell: null,
  place: 'Dublin, Ireland',
  countryCode: 'IE',
  countryName: 'Ireland',
  county: 'Dublin',
  weather: null,
  air: null,
  loading: false,
  lastError: null,
  checkedAt: null,
  rules: S.DEFAULT_RULES,
  publicHealth: { generated_at: null, items: [] },
  wastewater: { generated_at: null, items: [] },
  warnings: { generated_at: null, items: [] },
  sourceStatus: { generated_at: null, sources: {} },
  wx: { layer: 'temperature', offset: 0, timer: null },
  story: { list: [], index: 0, timer: null, filter: 'all', touched: false },
};
const REDUCED_MOTION = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast';
const AIR_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const REVERSE_URL = 'https://api.bigdatacloud.net/data/reverse-geocode-client';
const HPSC_URL = 'https://www.hpsc.ie/';
const PRIORITY = { critical: 4, high: 3, moderate: 2, low: 1, unknown: 0 };

/* ---------- formatting ---------- */

function safeText(value) {
  return String(value ?? '').replace(
    /[&<>'"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c],
  );
}
function safeUrl(value, fallback = '#') {
  return /^https:\/\//i.test(String(value || '')) ? safeText(value) : fallback;
}
function fmtTime(date = new Date()) {
  return new Intl.DateTimeFormat('en-IE', { hour: '2-digit', minute: '2-digit' }).format(date);
}
function fmtDate(value) {
  const d = value ? new Date(value) : null;
  if (!d || Number.isNaN(d.getTime())) return 'unknown date';
  return new Intl.DateTimeFormat('en-IE', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}
function fmtDateTime(value) {
  const d = value ? new Date(value) : null;
  if (!d || Number.isNaN(d.getTime())) return 'unknown time';
  return new Intl.DateTimeFormat('en-IE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}
function radiusKm() {
  return Number(els.radius.value);
}
function inIreland() {
  return state.countryCode === 'IE';
}
function mapsSearch(query) {
  if (state.coords)
    return `https://www.google.com/maps/search/${encodeURIComponent(query)}/@${state.coords.latitude},${state.coords.longitude},14z`;
  return `https://www.google.com/maps/search/${encodeURIComponent(`${query} near ${state.place || 'Ireland'}`)}`;
}
function updateNearbyLinks() {
  els.supportLink.href = mapsSearch('pharmacy health centre');
  els.pharmacyLink.href = mapsSearch('pharmacy');
  els.healthcareLink.href = mapsSearch('health centre urgent care');
  els.essentialsLink.href = mapsSearch('grocery water');
  els.indoorLink.href = mapsSearch('indoor public places');
}

/* ---------- weather helpers ---------- */

const WEATHER_LABELS = {
  0: ['Clear', 'Clear night'],
  1: ['Mostly clear', 'Mostly clear night'],
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Rime fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  56: 'Freezing drizzle',
  57: 'Heavy freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Freezing rain',
  67: 'Heavy freezing rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Rain showers',
  81: 'Showers',
  82: 'Heavy showers',
  85: 'Snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  99: 'Severe thunderstorm with hail',
};
const RAIN_CODES = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82];
const STORM_CODES = [95, 96, 99];
function weatherLabel(code, isDay) {
  const v = WEATHER_LABELS[code];
  if (Array.isArray(v)) return isDay === 1 ? v[0] : v[1];
  return v || 'Current conditions';
}
function weatherIcon(code, isDay) {
  if (RAIN_CODES.includes(code)) return '🌧';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return '❄️';
  if (STORM_CODES.includes(code)) return '⛈';
  if ([45, 48].includes(code)) return '🌫';
  if (code === 0) return isDay === 1 ? '☀️' : '🌙';
  if ([1, 2].includes(code)) return isDay === 1 ? '🌤' : '☁️';
  return '☁️';
}
function airBand(aqi) {
  if (aqi == null || Number.isNaN(aqi)) return { label: 'Unavailable', level: 'unknown' };
  if (aqi <= 20) return { label: 'Good', level: 'low' };
  if (aqi <= 40) return { label: 'Fair', level: 'low' };
  if (aqi <= 60) return { label: 'Moderate', level: 'moderate' };
  if (aqi <= 80) return { label: 'Poor', level: 'high' };
  if (aqi <= 100) return { label: 'Very poor', level: 'high' };
  return { label: 'Extremely poor', level: 'critical' };
}
function hourIndex(times, target) {
  if (!times?.length || !target) return -1;
  const idx = times.findIndex((t) => t.slice(0, 13) === target.slice(0, 13));
  return idx < 0 ? 0 : idx;
}

/* ---------- data loading ---------- */

async function getJson(path, fallback) {
  try {
    const r = await fetch(`${path}?ts=${Date.now()}`);
    if (!r.ok) throw new Error(`${path} unavailable`);
    return await r.json();
  } catch (_) {
    return fallback;
  }
}

async function loadStaticIntelligence() {
  const [rules, health, wastewater, warnings, status] = await Promise.all([
    getJson('data/freshness-rules.json', S.DEFAULT_RULES),
    getJson('data/public-health.json', { generated_at: null, items: [] }),
    getJson('data/ie-wastewater.json', { generated_at: null, items: [] }),
    getJson('data/weather-alerts.json', { generated_at: null, items: [] }),
    getJson('data/source-status.json', { generated_at: null, sources: {} }),
  ]);
  state.rules = rules;
  state.publicHealth = health;
  state.wastewater = wastewater;
  state.warnings = warnings;
  state.sourceStatus = status;
}

async function geocodePlace(place) {
  const r = await fetch(`${GEO_URL}?name=${encodeURIComponent(place)}&count=1&language=en&format=json`);
  if (!r.ok) throw new Error('Location search unavailable');
  const data = await r.json();
  if (!data.results?.length) throw new Error('Location not found');
  const hit = data.results[0];
  return {
    latitude: hit.latitude,
    longitude: hit.longitude,
    label: [hit.name, hit.admin2, hit.admin1, hit.country]
      .filter(Boolean)
      .filter((v, i, a) => a.indexOf(v) === i)
      .join(', '),
    countryCode: hit.country_code || null,
    countryName: hit.country || null,
    county: hit.admin2 || hit.admin1 || null,
  };
}

function countyFromReverse(data) {
  const admin = data?.localityInfo?.administrative || [];
  const named = admin.find((a) => /county/i.test(`${a.name || ''} ${a.description || ''}`));
  if (named?.name) return named.name;
  return data?.principalSubdivision || null;
}

async function reverseResolveLocation(coords) {
  try {
    const params = new URLSearchParams({
      latitude: coords.latitude,
      longitude: coords.longitude,
      localityLanguage: 'en',
    });
    const r = await fetch(`${REVERSE_URL}?${params}`);
    if (!r.ok) throw new Error('Reverse location unavailable');
    const data = await r.json();
    const county = countyFromReverse(data);
    return {
      label: [data.city || data.locality, county, data.countryName]
        .filter(Boolean)
        .filter((v, i, a) => a.indexOf(v) === i)
        .join(', '),
      countryCode: data.countryCode || null,
      countryName: data.countryName || null,
      county,
    };
  } catch (_) {
    return {
      label: `Nearby (${coords.latitude.toFixed(2)}, ${coords.longitude.toFixed(2)})`,
      countryCode: null,
      countryName: null,
      county: null,
    };
  }
}

async function fetchLiveContext(coords) {
  const { latitude, longitude } = coords;
  const weatherParams = new URLSearchParams({
    latitude,
    longitude,
    current:
      'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,pressure_msl,cloud_cover',
    hourly: W.WEATHER_HOURLY.join(','),
    daily: 'sunrise,sunset,daylight_duration',
    forecast_days: '4',
    timezone: 'auto',
  });
  const airParams = new URLSearchParams({
    latitude,
    longitude,
    current: 'european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone',
    hourly: W.AIR_HOURLY.join(','),
    forecast_days: '4',
    timezone: 'auto',
  });
  const [wr, ar] = await Promise.allSettled([
    fetch(`${WEATHER_URL}?${weatherParams}`).then((r) => {
      if (!r.ok) throw new Error('Weather provider unavailable');
      return r.json();
    }),
    fetch(`${AIR_URL}?${airParams}`).then((r) => {
      if (!r.ok) throw new Error('Air-quality provider unavailable');
      return r.json();
    }),
  ]);
  state.weather = wr.status === 'fulfilled' ? wr.value : null;
  state.air = ar.status === 'fulfilled' ? ar.value : null;
  if (!state.weather && !state.air) throw new Error('Live weather and air providers are unavailable');
}

/* ---------- matching ---------- */

function matchCtx() {
  return {
    countryCode: state.countryCode,
    place: state.place,
    county: state.county,
    coords: state.coords,
    radiusKm: radiusKm(),
  };
}
function fresh(item) {
  return S.freshness(item, state.rules);
}
function wastewaterScore(item) {
  return S.wastewaterMatch(item, matchCtx());
}
function resultWeight(item) {
  const v = String(item.result_category || '').toLowerCase();
  if (v === 'positive') return 4;
  if (v.includes('weak')) return 3;
  if (v.includes('undetect')) return 1;
  return 0;
}
function wastewaterLabel(item) {
  const score = wastewaterScore(item);
  const distance = S.catchmentDistanceKm(item, state.coords);
  if (score === 5 && distance != null)
    return `Catchment centre about ${distance.toFixed(distance < 10 ? 1 : 0)} km away`;
  if (score === 4) return 'Named catchment match';
  if (score === 3) return 'Same county';
  return 'Elsewhere in Ireland';
}

/** Local wastewater results matched to the user, best match first. */
function localWastewater() {
  if (!inIreland()) return [];
  return (state.wastewater.items || [])
    .filter((i) => wastewaterScore(i) > 0 && fresh(i).state !== 'hidden')
    .sort(
      (a, b) =>
        wastewaterScore(b) - wastewaterScore(a) ||
        resultWeight(b) - resultWeight(a) ||
        String(b.sample_date).localeCompare(String(a.sample_date)),
    );
}

/** Active official weather warnings, those covering the user's county first. */
function activeWarnings() {
  return (state.warnings.items || [])
    .filter((w) => S.warningActive(w))
    .map((w) => ({ ...w, coversCounty: inIreland() && S.warningCoversCounty(w, state.county) }))
    .sort((a, b) => Number(b.coversCounty) - Number(a.coversCounty));
}

function officialItems() {
  const items = (state.publicHealth.items || []).filter((i) => fresh(i).state !== 'hidden');
  const irish = items.filter((i) => (i.countries || []).includes('IE'));
  const outbreaks = items.filter(
    (i) => i.source_kind === 'global_outbreak' && !(i.countries || []).includes('IE'),
  );
  const regional = items.filter(
    (i) => (i.regions || []).includes('EU_EEA') && !(i.countries || []).includes('IE'),
  );
  return { irish, outbreaks, regional };
}

/* ---------- signals (the things that can become "what matters now") ---------- */

function environmentSignals() {
  const w = state.weather?.current;
  const a = state.air?.current;
  const out = [];
  const env = (key, level, title, summary, action, query, observed) => ({
    key,
    level,
    title,
    summary,
    action,
    query,
    kind: 'environment',
    updated: `Open-Meteo model, ${observed ? String(observed).replace('T', ' ') : 'now'} local time`,
  });
  if (w) {
    const amount = w.rain || w.precipitation || 0;
    if (amount > 0 || RAIN_CODES.includes(w.weather_code) || STORM_CODES.includes(w.weather_code))
      out.push(
        env(
          'rain',
          amount >= 5 ? 'high' : 'low',
          'Rain now',
          `${weatherLabel(w.weather_code, w.is_day)} at your location.`,
          'Allow extra travel time and take care on wet surfaces.',
          'indoor public places',
          w.time,
        ),
      );
    const feels = w.apparent_temperature ?? w.temperature_2m;
    if (feels >= 27)
      out.push(
        env(
          'heat',
          feels >= 32 ? 'high' : 'moderate',
          'Heat exposure',
          `Feels like ${Math.round(feels)}°C.`,
          'Hydrate regularly and reduce strenuous activity in the hottest period.',
          'water grocery indoor public places',
          w.time,
        ),
      );
    if (feels <= 2)
      out.push(
        env(
          'cold',
          feels <= -2 ? 'high' : 'moderate',
          'Cold exposure',
          `Feels like ${Math.round(feels)}°C.`,
          'Use warm layers, take care on icy surfaces and check on people vulnerable to cold.',
          'indoor public places',
          w.time,
        ),
      );
    if ((w.wind_speed_10m || 0) >= 50)
      out.push(
        env(
          'wind',
          w.wind_speed_10m >= 70 ? 'high' : 'moderate',
          'Strong wind',
          `Wind around ${Math.round(w.wind_speed_10m)} km/h.`,
          'Take care outdoors and check Met Éireann warnings before exposed travel.',
          'indoor public places',
          w.time,
        ),
      );
    const idx = hourIndex(state.weather.hourly?.time, w.time);
    const uv = idx >= 0 ? state.weather.hourly.uv_index?.[idx] : null;
    if ((uv || 0) >= 6)
      out.push(
        env(
          'uv',
          uv >= 8 ? 'high' : 'moderate',
          'UV exposure',
          `UV index around ${Number(uv).toFixed(1)}.`,
          'Limit unprotected sun exposure.',
          'shade indoor public places',
          w.time,
        ),
      );
  }
  const air = airBand(a?.european_aqi);
  if (a && !['low', 'unknown'].includes(air.level))
    out.push({
      ...env(
        'air',
        air.level,
        'Air quality',
        `European AQI is ${Math.round(a.european_aqi)} (${air.label.toLowerCase()}).`,
        'If you are sensitive to air pollution, reduce prolonged outdoor exposure and check EPA Ireland monitoring.',
        'indoor public places pharmacy',
        a.time,
      ),
      url: 'https://airquality.ie/',
    });
  return out;
}

function warningAction(w) {
  const h = String(w.hazard || '').toLowerCase();
  if (h.includes('flood')) return 'Avoid flooded routes and never drive or walk through flood water.';
  if (h.includes('rain')) return 'Expect surface water and spot flooding; allow extra travel time.';
  if (h.includes('thunder')) return 'Limit exposed outdoor activity while the warning applies.';
  if (h.includes('wind') || h.includes('gale')) return 'Avoid exposed routes and coasts; secure loose objects.';
  if (h.includes('snow') || h.includes('ice')) return 'Allow extra travel time and take care on footpaths and roads.';
  if (h.includes('high temperature')) return 'Reduce heat exposure, hydrate and check on vulnerable people.';
  if (h.includes('low temperature')) return 'Limit prolonged cold exposure and check on vulnerable people.';
  return 'Open the official warning and follow Met Éireann and local-authority advice.';
}
function capitalise(value) {
  return value ? value[0].toUpperCase() + value.slice(1) : '';
}

function warningSignals() {
  return activeWarnings()
    .filter((w) => w.coversCounty)
    .map((w) => ({
      key: `warning-${w.id}`,
      level: w.colour === 'red' ? 'critical' : w.colour === 'orange' ? 'high' : 'moderate',
      title: `${w.colour === 'unknown' ? '' : `${capitalise(w.colour)} `}${w.hazard} warning`,
      summary: `Met Éireann warning for ${w.area}. Valid ${fmtDateTime(w.onset)} to ${fmtDateTime(w.expires)}.`,
      action: warningAction(w),
      query: 'indoor public places',
      kind: 'official-weather',
      url: w.url,
      updated: `issued ${fmtDateTime(w.issued_at)}`,
    }));
}

function wastewaterSignals() {
  return localWastewater()
    .filter((i) => fresh(i).state === 'current' && resultWeight(i) >= 3)
    .slice(0, 2)
    .map((i) => ({
      key: `wastewater-${i.id}`,
      level: resultWeight(i) === 4 ? 'moderate' : 'low',
      title: `SARS-CoV-2 in wastewater · ${i.catchment}`,
      summary: `HPSC reported a ${String(i.result_category).toLowerCase()} result (${wastewaterLabel(i).toLowerCase()}). This is population surveillance, not evidence of a nearby case or personal exposure.`,
      action: 'Treat this as local circulation context and follow current HSE advice if it is relevant to you.',
      query: 'health centre pharmacy',
      kind: 'local-public-health',
      url: i.url,
      updated: `sample ${fmtDate(i.sample_date)}, HPSC report published ${fmtDate(i.published_at)}`,
    }));
}

/** Only current signals are listed; stale data can never become the main concern. */
function deriveContext() {
  const conditions = [...warningSignals(), ...environmentSignals(), ...wastewaterSignals()].sort(
    (x, y) => PRIORITY[y.level] - PRIORITY[x.level],
  );
  const top = conditions[0] || null;
  return {
    conditions,
    top,
    title: top ? top.title : 'Nothing current needs your attention',
    summary: top
      ? top.summary
      : 'Current weather, air quality, Met Éireann warnings and recent official surveillance do not produce a signal for this location.',
    action: top ? top.action : 'No specific action. Keep following Met Éireann and HSE advice as usual.',
  };
}

/* ---------- rendering ---------- */

function factsHtml(rows) {
  return rows.map(([k, v]) => `<div><span>${safeText(k)}</span><strong>${safeText(v)}</strong></div>`).join('');
}

function renderContext(c) {
  const w = state.weather?.current;
  els.contextTitle.textContent = c.title;
  els.contextSummary.textContent = c.summary;
  const live = !state.loading && !state.lastError && w;
  els.contextBadge.textContent = state.loading ? 'UPDATING' : live ? 'LIVE' : 'PARTIAL';
  els.contextBadge.className = `context-badge ${live ? '' : 'warn'}`;
  const weatherText = w
    ? `${weatherIcon(w.weather_code, w.is_day)} ${weatherLabel(w.weather_code, w.is_day)} · ${Math.round(w.temperature_2m)}°C`
    : 'Unavailable';
  const warnings = activeWarnings().filter((x) => x.coversCounty).length;
  const ww = localWastewater()[0];
  let wwText = inIreland() ? 'No matched catchment' : 'Ireland only';
  if (ww)
    wwText =
      fresh(ww).state === 'current'
        ? `${ww.result_category} · sample ${fmtDate(ww.sample_date)}`
        : `No current data (last sample ${fmtDate(ww.sample_date)})`;
  let warningText = 'Ireland only';
  if (inIreland()) warningText = warnings ? `${warnings} for your county` : 'None for your county';
  els.contextFacts.innerHTML = factsHtml([
    ['Weather now', weatherText],
    ['Met Éireann warnings', warningText],
    ['Local wastewater', wwText],
    ['Checked', state.checkedAt ? fmtTime(state.checkedAt) : '—'],
  ]);
  els.contextAction.innerHTML = `<strong>Next action</strong><p>${safeText(c.action)}</p>${
    c.top?.updated ? `<p class="signal-updated">Last updated: ${safeText(c.top.updated)}</p>` : ''
  }`;
  if (c.top) els.supportLink.href = c.top.url ? safeUrl(c.top.url) : mapsSearch(c.top.query);
  els.contextProvenance.innerHTML = factsHtml([
    ['Location', `${state.place || 'Unresolved'}${state.county ? ` · county: ${state.county}` : ''}`],
    ['Weather and air', w ? `Open-Meteo model, ${String(w.time).replace('T', ' ')} local time` : 'Unavailable'],
    ['Weather warnings', `Met Éireann via MeteoAlarm · list last changed ${fmtDateTime(state.warnings.generated_at)}`],
    ['Public health', `HPSC, ECDC and WHO · sources checked ${fmtDateTime(state.sourceStatus.generated_at)}`],
  ]);
}

function statusCard(icon, title, status, detail, tone = 'neutral', link = '') {
  const inner = `<article class="vicinity-card ${tone}"><div class="vicinity-icon">${icon}</div><div><span>${safeText(title)}</span><strong>${safeText(status)}</strong><small>${safeText(detail)}</small></div></article>`;
  return link ? `<a class="vicinity-link" href="${link}" target="_blank" rel="noopener">${inner}</a>` : inner;
}

function renderVicinity(c) {
  const w = state.weather?.current;
  const a = state.air?.current;
  const air = airBand(a?.european_aqi);
  const ww = localWastewater()[0];
  const wf = ww ? fresh(ww) : null;
  const warnings = activeWarnings().filter((x) => x.coversCounty);
  const envTop = c.conditions.find((x) => x.kind === 'environment' && x.key !== 'air');
  let wwStatus = 'No matched catchment';
  let wwDetail = 'HPSC catchments are matched by name, county or approximate distance.';
  let wwTone = 'unknown';
  if (ww) {
    wwStatus = wf.state === 'current' ? ww.result_category : 'No current data';
    wwDetail = `${ww.catchment} · sample ${fmtDate(ww.sample_date)}${
      wf.state === 'current' ? '' : ` (${S.describeAge(wf.ageDays)}, not used for alerts)`
    }`;
    if (wf.state === 'current') wwTone = resultWeight(ww) >= 3 ? 'moderate' : 'good';
  }
  let airTone = air.level;
  if (air.level === 'low') airTone = 'good';
  els.vicinityGrid.innerHTML = [
    statusCard(
      '⚠️',
      'Official weather warnings',
      warnings.length ? `${warnings.length} active for ${state.county}` : 'None for your county',
      warnings.length
        ? warnings.map((x) => x.event).join(', ')
        : `Met Éireann list last changed ${fmtDateTime(state.warnings.generated_at)}`,
      warnings.length ? 'moderate' : 'good',
      'https://www.met.ie/warnings',
    ),
    statusCard(
      '🌦',
      'Weather now',
      envTop ? envTop.title : w ? 'Low concern' : 'Unavailable',
      w ? `${weatherLabel(w.weather_code, w.is_day)} · modelled at ${String(w.time).slice(11, 16)}` : 'Provider unavailable',
      envTop ? envTop.level : 'good',
    ),
    statusCard(
      '🌬',
      'Air quality',
      a ? air.label : 'Unavailable',
      a ? `European AQI ${Math.round(a.european_aqi)} · modelled at ${String(a.time).slice(11, 16)}` : 'Provider unavailable',
      airTone,
      'https://airquality.ie/',
    ),
    statusCard('🦠', 'Wastewater (SARS-CoV-2)', wwStatus, wwDetail, wwTone, ww ? safeUrl(ww.url) : HPSC_URL),
    statusCard(
      '🏥',
      'Healthcare nearby',
      'Search nearby',
      `Pharmacies and health centres around your ${radiusKm()} km area.`,
      'good',
      mapsSearch('health centre urgent care pharmacy'),
    ),
  ].join('');
  els.proximityBadge.textContent = `${radiusKm()} km · ${state.county || state.countryName || 'location unresolved'}`;
}

function renderWarnings() {
  const all = activeWarnings();
  els.weatherWarningMeta.textContent = `List last changed ${fmtDateTime(state.warnings.generated_at)}`;
  if (!all.length) {
    els.weatherWarningGrid.innerHTML =
      '<div class="all-clear"><strong>No active Met Éireann warnings.</strong><span>Checked against the official MeteoAlarm feed for Ireland. Always confirm on met.ie before travel.</span><a class="source-link" href="https://www.met.ie/warnings" target="_blank" rel="noopener">Met Éireann warnings ↗</a></div>';
    return;
  }
  els.weatherWarningGrid.innerHTML = all
    .slice(0, 8)
    .map(
      (w) =>
        `<article class="weather-warning-card warning-${safeText(w.colour)}"><div class="weather-warning-top"><span>${safeText(w.colour.toUpperCase())} · ${safeText(w.hazard)}</span><small>${w.coversCounty ? 'Covers your county' : 'Other area'}</small></div><h3>${safeText(w.area || w.title)}</h3><p class="signal-updated">Valid ${safeText(fmtDateTime(w.onset))} to ${safeText(fmtDateTime(w.expires))} · issued ${safeText(fmtDateTime(w.issued_at))}</p><p class="action"><strong>Practical action:</strong> ${safeText(warningAction(w))}</p><a class="source-link" href="${safeUrl(w.url)}" target="_blank" rel="noopener">Met Éireann warnings ↗</a></article>`,
    )
    .join('');
}

function freshnessBadge(item) {
  const f = fresh(item);
  const what = f.field === 'sample_date' ? 'sample' : 'published';
  if (f.state === 'current') return `<small class="fresh-badge current">${what} ${safeText(fmtDate(f.date))}</small>`;
  return `<small class="fresh-badge stale">STALE · ${what} ${safeText(fmtDate(f.date))}</small>`;
}

function publicHealthCard(item, extra = '') {
  const f = fresh(item);
  const staleNote =
    f.state === 'stale'
      ? `<p class="stale-note">This is ${safeText(S.describeAge(f.ageDays))}. Swasthya keeps it for reference but does not use it for alerts.</p>`
      : '';
  return `<article class="public-health-card ${f.state === 'stale' ? 'stale-card' : ''}"><div class="public-health-top"><span>${safeText(item.source)}</span>${freshnessBadge(item)}</div><h3>${safeText(item.title)}</h3><p>${safeText(item.summary || 'Official surveillance update.')}</p>${extra}${staleNote}<div class="health-precision"><strong>Geographic precision</strong><span>${safeText(item.geographic_precision || 'Source-specific')}</span></div><a class="source-link" href="${safeUrl(item.url)}" target="_blank" rel="noopener">Open official source ↗</a></article>`;
}

function renderPublicHealth() {
  const ww = localWastewater().slice(0, 4);
  const { irish, outbreaks, regional } = officialItems();
  const byFreshness = (a, b) =>
    Number(fresh(a).state !== 'current') - Number(fresh(b).state !== 'current') ||
    String(b.published_at).localeCompare(String(a.published_at));
  const cards = [
    ...ww.map((i) =>
      publicHealthCard(
        i,
        `<div class="health-precision"><strong>Catchment result</strong><span>${safeText(i.result_category)} · ${safeText(wastewaterLabel(i))}</span></div>`,
      ),
    ),
    ...irish.sort(byFreshness).slice(0, 6).map((i) => publicHealthCard(i)),
    ...regional.sort(byFreshness).slice(0, 2).map((i) => publicHealthCard(i)),
    ...outbreaks.sort(byFreshness).slice(0, 4).map((i) => publicHealthCard(i)),
  ];
  els.publicHealthMeta.textContent = 'Local wastewater → HPSC → ECDC → WHO';
  els.publicHealthGrid.innerHTML = cards.length
    ? cards.join('')
    : `<div class="all-clear"><strong>No recent official item in the connected feeds.</strong><span>This does not mean there is no disease activity. Check HPSC for the latest surveillance.</span><a class="source-link" href="${HPSC_URL}" target="_blank" rel="noopener">Open HPSC ↗</a></div>`;
}

function sourceState(id, entry) {
  const rule = state.rules.sources?.[id] || { warn_after_days: 30 };
  if (!entry.ok) return ['failing', 'Fetch failing'];
  const age = S.ageDays(entry.latest);
  if (age > rule.warn_after_days) return ['stale', `No new data for ${S.describeAge(age).replace(' old', '')}`];
  return ['ok', 'Up to date'];
}

function renderSourceHealth() {
  const sources = state.sourceStatus.sources || {};
  const ids = Object.keys(sources);
  els.sourceHealthMeta.textContent = `Checked ${fmtDateTime(state.sourceStatus.generated_at)}`;
  if (!ids.length) {
    els.sourceHealthGrid.innerHTML = '<p class="privacy-note">Source status is not available yet.</p>';
    return;
  }
  const rows = ids.map((id) => {
    const e = sources[id];
    const [tone, label] = sourceState(id, e);
    return `<tr><th scope="row"><a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${safeText(e.label || id)}</a></th><td><span class="source-pill ${tone}">${safeText(label)}</span></td><td>${safeText(fmtDate(e.latest))}</td><td>${safeText(fmtDateTime(e.last_success_at))}</td><td>${safeText(e.error || e.note || '')}</td></tr>`;
  });
  rows.push(
    `<tr><th scope="row"><a href="https://www.met.ie/warnings" target="_blank" rel="noopener">Met Éireann warnings (MeteoAlarm)</a></th><td><span class="source-pill ok">Checked hourly</span></td><td>${safeText(fmtDate(state.warnings.generated_at))}</td><td>—</td><td>A failed fetch fails the hourly job.</td></tr>`,
  );
  els.sourceHealthGrid.innerHTML = `<div class="table-scroll"><table class="source-table"><thead><tr><th scope="col">Source</th><th scope="col">Status</th><th scope="col">Newest data</th><th scope="col">Last good fetch</th><th scope="col">Notes</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

function alertLabel(kind) {
  if (kind === 'official-weather') return 'OFFICIAL WARNING';
  if (kind === 'local-public-health') return 'OFFICIAL LOCAL';
  return 'LIVE · MODELLED';
}
function alertWhy(kind) {
  if (kind === 'official-weather')
    return 'A Met Éireann warning names your county. The warning area is official; your exact location may sit at its edge.';
  if (kind === 'local-public-health')
    return 'A recent HPSC wastewater result matched your catchment or county. It does not identify a patient or prove exposure.';
  return 'Generated from current modelled weather or air quality at your location. A general-awareness rule, not an official warning.';
}

function renderAlerts(c) {
  els.alertGrid.innerHTML = c.conditions.length
    ? c.conditions
        .map(
          (a) =>
            `<article class="alert-card ${PRIORITY[a.level] >= 3 ? 'high-alert-card' : ''}"><div class="alert-top"><span class="severity ${a.level === 'critical' ? 'high' : a.level}">${safeText(a.level)}</span><span class="label">${alertLabel(a.kind)}</span></div><h3>${safeText(a.title)}</h3><p>${safeText(a.summary)}</p><p class="action"><strong>Do this now:</strong> ${safeText(a.action)}</p><p class="signal-updated">Last updated: ${safeText(a.updated || 'unknown')}</p><div class="alert-actions"><a class="mini-action primary" href="${a.url ? safeUrl(a.url) : mapsSearch(a.query)}" target="_blank" rel="noopener">${a.url ? 'Official source' : 'Nearby option'} ↗</a><a class="mini-action" href="${mapsSearch('health centre pharmacy')}" target="_blank" rel="noopener">Nearby healthcare ↗</a></div><details class="alert-details"><summary>Why this is shown</summary><p>${alertWhy(a.kind)}</p></details></article>`,
        )
        .join('')
    : '<div class="all-clear"><strong>Nothing current needs your attention.</strong><span>Stale surveillance is never shown here. The sections below list everything Swasthya checked.</span></div>';
  els.signalMetric.textContent = c.conditions.length;
}

function renderCoverage() {
  els.coverageNote.hidden = inIreland();
  if (!inIreland())
    els.coverageNote.textContent = `Swasthya currently covers Ireland only. For ${state.countryName || 'this location'} you will see live weather and air quality, but no local warnings or surveillance.`;
}

function renderAll() {
  const c = deriveContext();
  renderCoverage();
  renderContext(c);
  renderVicinity(c);
  renderWarnings();
  renderPublicHealth();
  renderAlerts(c);
  renderSourceHealth();
  renderExplorer();
  renderPlanDay();
  renderBriefing(c);
  renderSync();
  return c;
}

/* ---------- weather explorer (layers × 72-hour timeline) ---------- */

function layerById(id) {
  return W.LAYERS.find((l) => l.id === id) || W.LAYERS[0];
}
function wxBase() {
  const h = state.weather?.hourly;
  return h ? W.hourIndex(h.time, state.weather.current?.time) : 0;
}
function wxMaxOffset() {
  const h = state.weather?.hourly;
  if (!h?.time?.length) return 0;
  return Math.max(0, Math.min(72, h.time.length - 1 - wxBase()));
}
function num(v) {
  return v == null || !Number.isFinite(Number(v)) ? null : Number(v);
}
/** Every weather and air value at one forecast hour, matched by local time. */
function valuesAt(i) {
  const h = state.weather?.hourly;
  if (!h) return {};
  const out = { time: h.time[i] };
  for (const k of W.WEATHER_HOURLY) out[k] = num(h[k]?.[i]);
  const a = state.air?.hourly;
  if (a?.time) {
    const j = a.time.findIndex((t) => String(t).slice(0, 13) === String(out.time).slice(0, 13));
    if (j >= 0) for (const k of W.AIR_HOURLY) out[k] = num(a[k]?.[j]);
  }
  out.trend = W.pressureTrend(h.pressure_msl, i);
  return out;
}
function seriesFor(layer, key, from, to) {
  const out = [];
  for (let i = from; i <= to; i += 1) out.push(valuesAt(i)[key] ?? null);
  return out;
}
function fmtVal(v, digits = 0) {
  return v == null ? '—' : Number(v).toFixed(digits);
}
function hourLabel(iso) {
  if (!iso) return '';
  const [d, t] = String(iso).split('T');
  const date = new Date(`${d}T12:00:00`);
  const day = new Intl.DateTimeFormat('en-IE', { weekday: 'short', day: 'numeric', month: 'short' }).format(date);
  return `${day}, ${t.slice(0, 5)}`;
}
function layerValueText(layer, v) {
  const main = v[layer.key];
  if (layer.id === 'pollen' && main == null) return { value: '—', sub: 'Not in season' };
  let sub = '';
  if (layer.alt && v[layer.alt] != null) sub = `${fmtVal(v[layer.alt], layer.id === 'rain' ? 1 : 0)} ${layer.altLabel}`;
  if (layer.id === 'wind') sub = `${sub} · from ${W.compass(v.wind_direction_10m)}`;
  if (layer.id === 'pressure') sub = v.trend.delta == null ? v.trend.label : `${v.trend.label} (${v.trend.delta > 0 ? '+' : ''}${v.trend.delta.toFixed(1)} in 3 h)`;
  if (layer.id === 'uv') sub = W.uvBand(main);
  if (layer.id === 'air') sub = `${W.aqiBand(main)}${v.pm2_5 != null ? ` · PM2.5 ${fmtVal(v.pm2_5, 1)}` : ''}`;
  if (layer.id === 'pollen') sub = `${W.pollenBand(main)} grass${v.birch_pollen != null ? ` · birch ${fmtVal(v.birch_pollen)}` : ''}`;
  return { value: fmtVal(main, layer.digits), sub: sub.trim() };
}

function renderLayerChips() {
  els.layerChips.innerHTML = W.LAYERS.map(
    (l) =>
      `<button type="button" role="tab" class="layer-chip ${l.id === state.wx.layer ? 'active' : ''}" aria-selected="${l.id === state.wx.layer}" data-layer="${l.id}"><span class="chip-dot" style="background:${W.colourFor(l, (l.scale[0] + l.scale[1]) / 2)}"></span>${safeText(l.label)}</button>`,
  ).join('');
}

function renderTimeChips(max) {
  const opts = [
    [0, 'Now'],
    [24, '+24h'],
    [48, '+48h'],
    [72, '+72h'],
  ];
  els.timeChips.innerHTML = opts
    .map(
      ([o, label]) =>
        `<button type="button" class="time-chip ${state.wx.offset === o ? 'active' : ''}" data-offset="${o}" ${o > max ? 'disabled' : ''}>${label}</button>`,
    )
    .join('');
  els.hourSlider.max = String(max);
  els.hourSlider.value = String(state.wx.offset);
}

/** Draw the chart at its on-screen width so labels stay readable on phones. */
function chartWidth() {
  const w = Math.round(els.wxChart?.parentElement?.clientWidth || 720);
  return Math.max(300, Math.min(720, w));
}
function chartSvg(layer, base, max) {
  const W_ = chartWidth();
  const H = 210;
  const top = 18;
  const bottom = 172;
  const series = seriesFor(layer, layer.key, base, base + max);
  const alt = layer.alt && layer.id !== 'pollen' ? seriesFor(layer, layer.alt, base, base + max) : null;
  const vals = [...series, ...(layer.id === 'temperature' || layer.id === 'wind' ? alt || [] : [])].filter((x) => x != null);
  if (!vals.length) return `<text x="${W_ / 2}" y="105" text-anchor="middle" class="chart-empty">${layer.id === 'pollen' ? 'Pollen is not forecast at this time of year' : 'No forecast available for this layer'}</text>`;
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (layer.bars || layer.id === 'uv' || layer.id === 'air' || layer.id === 'pollen') lo = 0;
  if (layer.id === 'rain') hi = 100;
  if (hi - lo < 1) hi = lo + 1;
  const pad = (hi - lo) * 0.12;
  const yMin = layer.bars ? lo : lo - pad;
  const yMax = hi + (layer.bars ? 0 : pad);
  const n = Math.max(1, series.length - 1);
  const x = (i) => (i / n) * W_;
  const y = (v) => bottom - ((v - yMin) / (yMax - yMin)) * (bottom - top);
  const times = state.weather.hourly.time.slice(base, base + max + 1);
  const stops = series
    .map((v, i) => (i % 3 === 0 || i === series.length - 1 ? `<stop offset="${((i / n) * 100).toFixed(1)}%" stop-color="${W.colourFor(layer, v)}"/>` : ''))
    .join('');
  const grid = times
    .map((t, i) => {
      if (String(t).slice(11, 13) !== '00' || i === 0) return '';
      const day = new Intl.DateTimeFormat('en-IE', { weekday: 'short' }).format(new Date(`${String(t).slice(0, 10)}T12:00:00`));
      return `<line x1="${x(i)}" x2="${x(i)}" y1="${top - 6}" y2="${bottom}" class="day-line"/><text x="${x(i) + 5}" y="${top + 2}" class="day-label">${day}</text>`;
    })
    .join('');
  let body = '';
  if (layer.bars) {
    const bw = W_ / (series.length + 1);
    body = series
      .map((v, i) => (v == null ? '' : `<rect x="${x(i) - bw / 2}" y="${y(v)}" width="${Math.max(2, bw - 1.5)}" height="${bottom - y(v)}" fill="url(#wxGrad)" rx="1.5"/>`))
      .join('');
    const mm = seriesFor(layer, 'precipitation', base, base + max);
    const mmMax = Math.max(1, ...mm.filter((v) => v != null));
    body += `<polyline class="alt-line" points="${mm.map((v, i) => `${x(i)},${bottom - ((v || 0) / mmMax) * (bottom - top) * 0.6}`).join(' ')}"/>`;
  } else {
    const pts = series.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
    body = `<path d="${line}L${pts[pts.length - 1][0]},${bottom}L${pts[0][0]},${bottom}Z" fill="url(#wxGrad)" opacity=".22"/><path d="${line}" class="main-line" stroke="url(#wxGrad)"/>`;
    if (alt && (layer.id === 'temperature' || layer.id === 'wind')) {
      const ap = alt.map((v, i) => (v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean);
      body += `<polyline class="alt-line" points="${ap.join(' ')}"/>`;
    }
  }
  const sel = Math.min(state.wx.offset, series.length - 1);
  const sv = series[sel];
  const marker = `<line x1="${x(sel)}" x2="${x(sel)}" y1="${top - 6}" y2="${bottom}" class="now-line"/>${sv == null || layer.bars ? '' : `<circle cx="${x(sel)}" cy="${y(sv)}" r="6" class="now-dot" fill="${W.colourFor(layer, sv)}"/>`}`;
  const axis = `<text x="4" y="${bottom + 18}" class="axis-label">${fmtVal(yMin, layer.digits)}${layer.unit === '%' ? '%' : ''}</text><text x="4" y="${top + 16}" class="axis-label">${fmtVal(yMax, layer.digits)}${layer.unit === '%' ? '%' : ''}</text><text x="${W_ - 4}" y="${bottom + 18}" text-anchor="end" class="axis-label">+${max} h</text>`;
  return `<defs><linearGradient id="wxGrad" x1="0" x2="1" y1="0" y2="0">${stops}</linearGradient></defs>${grid}${body}${marker}${axis}`;
}

function wxTile(label, value, sub, colour, layerId) {
  const inner = `<span class="tile-label"><i style="background:${colour}"></i>${safeText(label)}</span><strong>${safeText(value)}</strong><small>${safeText(sub)}</small>`;
  return layerId
    ? `<button type="button" class="wx-tile ${layerId === state.wx.layer ? 'active' : ''}" data-layer="${layerId}">${inner}</button>`
    : `<div class="wx-tile static">${inner}</div>`;
}

function renderExplorer() {
  if (!els.layerChips) return;
  const h = state.weather?.hourly;
  renderLayerChips();
  if (!h?.time?.length) {
    els.explorerMeta.textContent = state.loading ? 'Loading…' : 'Forecast unavailable';
    els.wxReadout.innerHTML = '<p class="privacy-note">The hourly forecast is not available right now.</p>';
    els.wxChart.innerHTML = '';
    els.wxTiles.innerHTML = '';
    els.wxOutlook.innerHTML = '';
    renderTimeChips(0);
    return;
  }
  const base = wxBase();
  const max = wxMaxOffset();
  state.wx.offset = Math.min(state.wx.offset, max);
  const i = base + state.wx.offset;
  const v = valuesAt(i);
  const layer = layerById(state.wx.layer);
  const { value, sub } = layerValueText(layer, v);
  const when = state.wx.offset === 0 ? 'Now' : `In ${state.wx.offset} h`;
  els.explorerMeta.textContent = `Model run for ${state.place.split(',')[0]} · ${fmtTime(state.checkedAt || new Date())}`;
  els.wxReadout.innerHTML = `<div class="readout-main"><span class="readout-swatch" style="background:${W.colourFor(layer, v[layer.key])}"></span><div><p class="readout-when">${safeText(when)} · ${safeText(hourLabel(v.time))} · ${weatherIcon(v.weather_code, v.is_day)} ${safeText(weatherLabel(v.weather_code, v.is_day))}</p><p class="readout-value"><strong>${safeText(value)}</strong><span>${safeText(layer.unit)}</span></p><p class="readout-sub">${safeText(layer.label)}${sub ? ` · ${safeText(sub)}` : ''}</p></div></div><p class="readout-note"><strong>For your health</strong>${safeText(W.healthNote(layer.id, v))}</p>`;
  els.wxChart.setAttribute('viewBox', `0 0 ${chartWidth()} 210`);
  els.wxChart.innerHTML = chartSvg(layer, base, max);
  els.wxChart.setAttribute('aria-label', `${layer.label} over the next ${max} hours`);
  els.wxLegend.innerHTML = `<span>${safeText(layer.label)}${layer.unit ? ` (${safeText(layer.unit)})` : ''}</span><span class="legend-bar" style="background:linear-gradient(90deg,${layer.colours.join(',')})"></span><span class="legend-ends"><b>${layer.scale[0]}</b><b>${layer.scale[1]}+</b></span>${layer.alt && layer.id !== 'pollen' ? `<span class="legend-alt">dashed: ${safeText(layer.id === 'rain' ? 'rain amount' : layer.altLabel)}</span>` : ''}`;
  renderTimeChips(max);
  els.wxTilesTitle.textContent = `${when} · ${hourLabel(v.time)}`;
  const daily = state.weather.daily;
  const dayIdx = daily?.time ? Math.max(0, daily.time.indexOf(String(v.time).slice(0, 10))) : -1;
  const sunrise = dayIdx >= 0 ? String(daily.sunrise?.[dayIdx] || '').slice(11, 16) : '';
  const sunset = dayIdx >= 0 ? String(daily.sunset?.[dayIdx] || '').slice(11, 16) : '';
  const daylight = dayIdx >= 0 && daily.daylight_duration ? daily.daylight_duration[dayIdx] / 3600 : null;
  const tiles = W.LAYERS.map((l) => {
    const t = layerValueText(l, v);
    return wxTile(l.label, `${t.value}${t.value === '—' || !l.unit ? '' : ` ${l.unit}`}`, t.sub || '', W.colourFor(l, v[l.key]), l.id);
  });
  tiles.push(
    wxTile('Cloud cover', `${fmtVal(v.cloud_cover)} %`, v.visibility != null ? `visibility ${(v.visibility / 1000).toFixed(v.visibility < 10000 ? 1 : 0)} km` : '', '#8fa39a'),
    wxTile('Daylight', sunrise && sunset ? `${sunrise}–${sunset}` : '—', daylight != null ? `${Math.floor(daylight)} h ${Math.round((daylight % 1) * 60)} min of daylight` : '', '#e5b85c'),
  );
  els.wxTiles.innerHTML = tiles.join('');
  const o = W.outlook(h, base, max);
  els.wxOutlook.innerHTML = o
    ? `<strong>Next ${o.hours} h at a glance</strong><p>${Math.round(o.min)}°C to ${Math.round(o.max)}°C · ${o.rainTotal.toFixed(o.rainTotal < 10 ? 1 : 0)} mm of rain · strongest gust ${Math.round(o.maxGust ?? 0)} km/h ${o.maxGustTime ? `(${safeText(hourLabel(o.maxGustTime))})` : ''}</p>`
    : '';
}


function dayWord(isoDay) {
  const today = String(state.weather?.current?.time || '').slice(0, 10);
  if (isoDay === today) return 'Today';
  const d = new Date(`${isoDay}T12:00:00`);
  const t = new Date(`${today}T12:00:00`);
  if ((d - t) / 86400000 === 1) return 'Tomorrow';
  return new Intl.DateTimeFormat('en-IE', { weekday: 'long' }).format(d);
}
function planCard(icon, title, body, tone = '') {
  return `<article class="plan-card ${tone}"><p class="plan-title"><span>${icon}</span>${safeText(title)}</p>${body}</article>`;
}
function renderPlanDay() {
  if (!els.planDay) return;
  const h = state.weather?.hourly;
  if (!h?.time?.length) {
    els.planDay.innerHTML = '';
    return;
  }
  const base = wxBase();
  const windows = W.bestWindows(h, base);
  const ice = W.iceRisk(h, base);
  const trips = W.commutes(h, base);
  const bring = W.whatToBring(h, base, state.weather.daily);
  const dry = W.dryingOutlook(h, base);
  const winBody = windows.length
    ? `<ol class="plan-list">${windows
        .map(
          (w, k) =>
            `<li><button type="button" class="plan-time" data-jump="${w.i - base}"><b>${safeText(dayWord(w.start.slice(0, 10)))} ${safeText(w.start.slice(11, 16))}–${safeText(w.end.slice(11, 16))}</b><span class="score-pill" style="--s:${w.score}">${w.score < 40 ? 'Poor' : k === 0 ? 'Best' : 'Next best'} · ${w.score}/100</span></button><small>${safeText(w.why)}</small></li>`,
        )
        .join('')}</ol>`
    : '<p class="plan-empty">No daylight left in the next 36 hours.</p>';
  const tripBody = trips.length
    ? `<ul class="plan-list">${trips
        .map(
          (t) =>
            `<li><span class="plan-row"><b>${safeText(t.label)}</b><span class="verdict verdict-${t.verdict.toLowerCase()}">${safeText(t.verdict)}</span></span><small>${safeText(dayWord(t.day))} from ${safeText(t.from)} · ${safeText(t.notes.join(', '))}</small></li>`,
        )
        .join('')}</ul>`
    : '<p class="plan-empty">No commute hours in range.</p>';
  const bringBody = `<ul class="bring-list">${bring.map((b) => `<li><span>${b.icon}</span><b>${safeText(b.label)}</b><small>${safeText(b.why)}</small></li>`).join('')}</ul>`;
  const iceBody = ice
    ? `<p class="plan-big warn">From ${safeText(dayWord(ice.time.slice(0, 10)).toLowerCase())} ${safeText(ice.time.slice(11, 16))}</p><small>Down to ${Math.round(ice.min)}°C with ${safeText(ice.reason)}. Untreated footpaths and steps may be slippery; falls are a common winter injury, especially for older people.</small>`
    : '<p class="plan-big ok">Unlikely</p><small>No near-freezing hours in the next 24 hours.</small>';
  const dryBody = dry
    ? `<p class="plan-big ${dry.verdict === 'Good' ? 'ok' : dry.verdict === 'Possible' ? 'mid' : 'warn'}">${safeText(dry.verdict)}</p><small>${safeText(dry.detail)}</small>`
    : '';
  els.planDay.innerHTML = [
    planCard('🚶', 'Best time to be outside', winBody, 'wide'),
    planCard('🚌', 'Commute check', trips.length ? tripBody : tripBody),
    planCard('🎒', 'Bring or wear', bringBody),
    planCard('🧊', 'Ice on paths', iceBody, ice ? 'alert' : ''),
    planCard('👕', 'Washing on the line', dryBody),
  ].join('');
}

function setWxOffset(o) {
  state.wx.offset = Math.max(0, Math.min(wxMaxOffset(), Number(o) || 0));
  renderExplorer();
}
function stopWxPlay() {
  clearInterval(state.wx.timer);
  state.wx.timer = null;
  els.wxPlay.textContent = '▶';
  els.wxPlay.setAttribute('aria-pressed', 'false');
}
function toggleWxPlay() {
  if (state.wx.timer) return stopWxPlay();
  if (state.wx.offset >= wxMaxOffset()) state.wx.offset = 0;
  els.wxPlay.textContent = '❚❚';
  els.wxPlay.setAttribute('aria-pressed', 'true');
  state.wx.timer = setInterval(() => {
    if (state.wx.offset >= wxMaxOffset()) return stopWxPlay();
    setWxOffset(state.wx.offset + 1);
  }, 260);
}

/* ---------- connected briefing (stories × reach rings) ---------- */

const SCOPE_RING = { local: 58, ireland: 98, europe: 136, world: 170 };

function briefingStories(c) {
  const stories = [];
  c.conditions.slice(0, 3).forEach((s) =>
    stories.push({
      id: s.key,
      scope: 'local',
      tag: alertLabel(s.kind),
      level: s.level,
      title: s.title,
      summary: s.summary,
      here: s.action,
      url: s.url || mapsSearch(s.query),
      linkLabel: s.url ? 'Official source' : 'Nearby option',
      meta: `Last updated: ${s.updated || 'unknown'}`,
      current: true,
      chain: [],
    }),
  );
  const h = state.weather?.hourly;
  if (h?.time?.length) {
    const base = wxBase();
    const o = W.outlook(h, base, wxMaxOffset());
    if (o) {
      const windy = (o.maxGust ?? 0) >= 55;
      const wet = o.rainTotal >= 15;
      const cold = o.min <= 2;
      const focus = windy ? 'wind' : wet ? 'rain' : cold ? 'temperature' : 'temperature';
      stories.push({
        id: 'outlook',
        scope: 'local',
        tag: 'FORECAST · MODELLED',
        level: windy || wet ? 'moderate' : 'low',
        title: `Next ${o.hours} hours around ${state.place.split(',')[0]}`,
        summary: `${Math.round(o.min)}°C to ${Math.round(o.max)}°C, about ${o.rainTotal.toFixed(o.rainTotal < 10 ? 1 : 0)} mm of rain, and gusts up to ${Math.round(o.maxGust ?? 0)} km/h${o.maxGustTime ? ` around ${hourLabel(o.maxGustTime)}` : ''}.`,
        here: windy
          ? 'Gusty spells ahead: take care on exposed routes and coasts.'
          : wet
            ? 'A wet few days: expect surface water and slippery footpaths.'
            : cold
              ? 'Cold nights ahead: keep homes heated and check on vulnerable neighbours.'
              : 'No notable weather concern in the model for the next three days.',
        explore: focus,
        meta: 'Open-Meteo model forecast, not an official warning',
        current: true,
        chain: [],
      });
    }
  }
  const items = [
    ...(state.publicHealth.items || []).filter((i) => fresh(i).state !== 'hidden'),
    ...localWastewater(),
  ];
  const threads = B.buildThreads(items, {
    isCurrent: (i) => fresh(i).state === 'current',
    isLocal: (i) => i.source_kind === 'wastewater_surveillance' && wastewaterScore(i) > 0,
  });
  threads
    .filter((t) => t.topic.id !== 'other' || t.current)
    .slice(0, 9 - stories.length)
    .forEach((t) => {
      const lead = t.lead.item;
      const chain = t.entries.slice(0, 5).map((e) => ({
        label: `${e.item.source} · ${fmtDate(e.date)}`,
        scope: e.scope,
        title: e.item.title,
        url: e.item.url,
        current: e.current,
      }));
      stories.push({
        id: `thread-${t.id}`,
        scope: t.scope,
        tag: t.topic.label.toUpperCase(),
        level: t.importance >= 2 ? 'moderate' : 'low',
        title: lead.title,
        summary: lead.summary || 'Official surveillance update.',
        here: t.topic.here,
        url: lead.url,
        linkLabel: 'Open official source',
        extraLink: t.topic.link,
        extraLabel: t.topic.linkLabel,
        meta: `${t.sources.join(', ')} · ${t.updates} ${t.updates === 1 ? 'update' : 'updates'}${t.spanDays ? ` over ${t.spanDays} days` : ''} · latest ${fmtDate(t.lead.date)}`,
        current: t.current,
        chain,
        connections: t.connections,
      });
    });
  return stories.map((s, i) => ({ ...s, n: i + 1 }));
}

function visibleStories() {
  const f = state.story.filter;
  return state.story.list.filter((s) => f === 'all' || s.scope === f);
}

function renderReach() {
  const list = state.story.list;
  const byScope = {};
  list.forEach((s) => (byScope[s.scope] = byScope[s.scope] || []).push(s));
  const rings = B.SCOPES.map(
    (sc) =>
      `<circle cx="180" cy="180" r="${SCOPE_RING[sc]}" class="ring ring-${sc}"/><text x="180" y="${180 - SCOPE_RING[sc] + 13}" text-anchor="middle" class="ring-label">${B.SCOPE_LABEL[sc].toUpperCase()}</text>`,
  ).join('');
  const active = list[state.story.index];
  const pins = B.SCOPES.flatMap((sc) => {
    const group = byScope[sc] || [];
    const r = SCOPE_RING[sc] - (sc === 'local' ? 22 : 18);
    return group.map((s, k) => {
      const spread = Math.min(300, group.length * 52);
      const angle = ((-90 + 160 + (group.length === 1 ? 0 : -spread / 2 + (spread / (group.length - 1)) * k)) * Math.PI) / 180;
      const cx = 180 + r * Math.cos(angle);
      const cy = 180 + r * Math.sin(angle);
      const on = active && active.id === s.id;
      const dim = state.story.filter !== 'all' && state.story.filter !== s.scope;
      return `<g class="pin ${on ? 'active' : ''} ${dim ? 'dim' : ''} ${s.current ? '' : 'stale'}" data-story="${s.n - 1}" tabindex="0" role="button" aria-label="Story ${s.n}: ${safeText(s.title)}"><title>${s.n}. ${safeText(s.title)}</title><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${on ? 15 : 12}"/><text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}" text-anchor="middle">${s.n}</text></g>`;
    });
  }).join('');
  els.reachMap.innerHTML = `<defs><radialGradient id="reachGlow"><stop offset="0%" stop-color="rgba(82,217,141,.35)"/><stop offset="100%" stop-color="rgba(82,217,141,0)"/></radialGradient></defs><circle cx="180" cy="180" r="176" fill="url(#reachGlow)" opacity=".35"/>${rings}<circle cx="180" cy="180" r="18" class="you-dot"/><text x="180" y="184" text-anchor="middle" class="you-label">YOU</text>${pins}`;
}

function renderSpotlight() {
  const list = state.story.list;
  const s = list[state.story.index];
  if (!s) {
    els.storySpotlight.innerHTML = '<div class="all-clear"><strong>No stories yet.</strong><span>Waiting for weather and official sources.</span></div>';
    return;
  }
  const playing = Boolean(state.story.timer);
  const segs = list
    .map((x, i) => `<button type="button" class="seg ${i < state.story.index ? 'done' : ''} ${i === state.story.index ? `now ${playing ? 'playing' : ''}` : ''}" data-story="${i}" aria-label="Story ${i + 1}"></button>`)
    .join('');
  const chain = s.chain?.length
    ? `<div class="chain" aria-label="How this story connects"><span class="chain-title">Connected reports</span><ol>${s.chain
        .map(
          (c) =>
            `<li class="${c.current ? '' : 'chain-old'}"><a href="${safeUrl(c.url)}" target="_blank" rel="noopener"><span class="scope-dot scope-${c.scope}"></span><b>${safeText(c.label)}</b><span>${safeText(c.title)}</span>${c.current ? '' : '<em>older than freshness limit</em>'}</a></li>`,
        )
        .join('')}</ol></div>`
    : '';
  const links = [
    s.explore ? `<button type="button" class="mini-action primary" data-explore="${s.explore}">Explore in the weather view ↓</button>` : '',
    s.url ? `<a class="mini-action primary" href="${safeUrl(s.url, s.url.startsWith('https://www.google.com') ? s.url : '#')}" target="_blank" rel="noopener">${safeText(s.linkLabel || 'Source')} ↗</a>` : '',
    s.extraLink ? `<a class="mini-action" href="${safeUrl(s.extraLink)}" target="_blank" rel="noopener">${safeText(s.extraLabel)} ↗</a>` : '',
  ].join('');
  els.storySpotlight.innerHTML = `<div class="segments" style="--story-ms:${STORY_MS}ms">${segs}</div><div class="spot-top"><span class="spot-num">${s.n}</span><span class="scope-badge scope-${s.scope}">${safeText(B.SCOPE_LABEL[s.scope])}</span><span class="spot-tag">${safeText(s.tag)}</span>${s.current ? '' : '<span class="fresh-badge stale">STALE</span>'}</div><h3>${safeText(s.title)}</h3><p class="spot-summary">${safeText(s.summary)}</p><div class="spot-here"><strong>What it means here</strong><p>${safeText(s.here)}</p></div>${chain}<p class="signal-updated">${safeText(s.meta)}</p><div class="spot-actions"><div class="alert-actions">${links}</div><div class="spot-nav"><button type="button" class="nav-btn" data-step="-1" aria-label="Previous story" ${state.story.index === 0 ? 'disabled' : ''}>‹</button><span>${s.n} / ${list.length}</span><button type="button" class="nav-btn" data-step="1" aria-label="Next story" ${state.story.index >= list.length - 1 ? 'disabled' : ''}>›</button></div></div>`;
}

function renderThreadList() {
  const counts = { all: state.story.list.length };
  state.story.list.forEach((s) => (counts[s.scope] = (counts[s.scope] || 0) + 1));
  els.scopeChips.innerHTML = ['all', ...B.SCOPES]
    .map(
      (sc) =>
        `<button type="button" class="scope-chip ${state.story.filter === sc ? 'active' : ''}" data-filter="${sc}" ${counts[sc] ? '' : 'disabled'}>${sc === 'all' ? 'All stories' : B.SCOPE_LABEL[sc]} <b>${counts[sc] || 0}</b></button>`,
    )
    .join('');
  const active = state.story.list[state.story.index];
  els.threadList.innerHTML = visibleStories()
    .map(
      (s) =>
        `<button type="button" class="thread-card ${active && active.id === s.id ? 'active' : ''} ${s.current ? '' : 'stale-card'}" data-story="${s.n - 1}"><span class="thread-num scope-${s.scope}">${s.n}</span><span class="thread-body"><span class="thread-meta"><span class="scope-badge scope-${s.scope}">${safeText(B.SCOPE_LABEL[s.scope])}</span>${safeText(s.tag)}</span><strong>${safeText(s.title)}</strong><small>${safeText(s.meta)}</small></span></button>`,
    )
    .join('');
}

const STORY_MS = 9000;
function renderBriefing(c) {
  if (!els.storySpotlight) return;
  const prevId = state.story.list[state.story.index]?.id;
  state.story.list = briefingStories(c || deriveContext());
  const keep = state.story.touched ? state.story.list.findIndex((s) => s.id === prevId) : -1;
  state.story.index = keep >= 0 ? keep : Math.min(state.story.index, Math.max(0, state.story.list.length - 1));
  renderStoryViews();
}
function renderStoryViews() {
  renderReach();
  renderSpotlight();
  renderThreadList();
}
function selectStory(i) {
  state.story.touched = true;
  state.story.index = Math.max(0, Math.min(state.story.list.length - 1, Number(i) || 0));
  if (state.story.timer) restartStoryTimer();
  renderStoryViews();
}
function stopStoryPlay() {
  clearInterval(state.story.timer);
  state.story.timer = null;
  els.storyPlay.setAttribute('aria-pressed', 'false');
  els.storyPlay.querySelector('.play-icon').textContent = '▶';
  els.storyPlayLabel.textContent = 'Play briefing';
  renderSpotlight();
}
function restartStoryTimer() {
  clearInterval(state.story.timer);
  state.story.timer = setInterval(() => {
    if (state.story.index >= state.story.list.length - 1) return stopStoryPlay();
    state.story.index += 1;
    renderStoryViews();
  }, STORY_MS);
}
function toggleStoryPlay() {
  if (state.story.timer) return stopStoryPlay();
  state.story.touched = true;
  if (state.story.index >= state.story.list.length - 1) state.story.index = 0;
  els.storyPlay.setAttribute('aria-pressed', 'true');
  els.storyPlay.querySelector('.play-icon').textContent = '❚❚';
  els.storyPlayLabel.textContent = 'Pause';
  restartStoryTimer();
  renderStoryViews();
}

/* ---------- sync status (like a live clock for every source) ---------- */

function renderSync() {
  if (!els.syncText) return;
  const now = new Date();
  const warnNext = W.nextRun(7, 1, now);
  const reportsNext = W.nextRun(17, 6, now);
  const mins = (d) => {
    const m = Math.max(1, Math.round((d - now) / 60000));
    return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
  };
  const live = Boolean(state.weather) && !state.lastError;
  els.syncPill.classList.toggle('partial', !live);
  els.syncText.textContent = `${live ? 'Live' : state.loading ? 'Updating' : 'Partial'} · weather ${state.checkedAt ? fmtTime(state.checkedAt) : '—'} · warnings next check in ${mins(warnNext)} · reports in ${mins(reportsNext)}`;
  els.syncPill.title = `Met Éireann warnings are checked hourly (next around ${fmtTime(warnNext)}). HPSC, ECDC and WHO reports are checked every 6 hours (next around ${fmtTime(reportsNext)}). Scheduled checks can run a few minutes late.`;
}

/* ---------- notifications (open tab only) ---------- */

function maybeNotify(c) {
  if (!els.notificationToggle.checked || !('Notification' in window) || Notification.permission !== 'granted')
    return;
  if (!c.top || PRIORITY[c.top.level] < 3) return;
  const fingerprint = `${state.county || ''}:${c.top.key}:${c.top.level}`;
  if (localStorage.getItem('swasthyaLiveFingerprint') === fingerprint) return;
  new Notification(`Swasthya: ${c.top.title}`, { body: c.action, tag: 'swasthya-live-context' });
  localStorage.setItem('swasthyaLiveFingerprint', fingerprint);
}

/* ---------- location flow ---------- */

function applyLocationMeta(meta) {
  if (meta.countryCode) state.countryCode = meta.countryCode.toUpperCase();
  if (meta.countryName) state.countryName = meta.countryName;
  state.county = meta.county ? String(meta.county).replace(/^County\s+/i, '') : null;
  if (meta.label) {
    state.place = meta.label;
    els.location.value = meta.label;
  }
}

async function refreshAt(coords, meta = null) {
  state.loading = true;
  state.lastError = null;
  state.coords = coords;
  if (meta) applyLocationMeta(meta);
  els.locationStatus.textContent = 'Updating weather, warnings and public-health context…';
  updateNearbyLinks();
  try {
    await fetchLiveContext(coords);
  } catch (err) {
    state.lastError = err.message;
  }
  state.loading = false;
  state.checkedAt = new Date();
  els.checkedMetric.textContent = fmtTime(state.checkedAt);
  els.areaMetric.textContent = state.county || state.place;
  els.locationStatus.textContent = state.lastError
    ? `Some live data is unavailable: ${state.lastError}`
    : `Updated for ${state.place}. Coordinates go to the weather and map providers for lookup and are not stored by Swasthya.`;
  maybeNotify(renderAll());
  updateNearbyLinks();
}

async function refreshFromPlace() {
  const place = els.location.value.trim();
  if (!place) return;
  els.locationStatus.textContent = 'Finding location…';
  try {
    const hit = await geocodePlace(place);
    await refreshAt({ latitude: hit.latitude, longitude: hit.longitude }, hit);
  } catch (err) {
    els.locationStatus.textContent = err.message;
  }
}

function useBrowserLocation() {
  if (!navigator.geolocation) {
    els.locationStatus.textContent = 'Location is not supported by this browser.';
    return;
  }
  els.locateButton.disabled = true;
  els.locationStatus.textContent = 'Requesting location permission…';
  navigator.geolocation.getCurrentPosition(
    async ({ coords }) => {
      const c = { latitude: coords.latitude, longitude: coords.longitude };
      await refreshAt(c, await reverseResolveLocation(c));
      els.locateButton.disabled = false;
    },
    () => {
      els.locationStatus.textContent = 'Location permission was unavailable. Enter a town instead.';
      els.locateButton.disabled = false;
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 180000 },
  );
}

function startLiveAwareness() {
  if (!navigator.geolocation) {
    els.liveToggle.checked = false;
    els.locationStatus.textContent = 'Live location is not supported by this browser.';
    return;
  }
  localStorage.setItem('swasthyaLiveAwareness', 'on');
  els.locationStatus.textContent = 'Live updates on. Swasthya refreshes when your approximate location changes.';
  state.watchId = navigator.geolocation.watchPosition(
    async ({ coords }) => {
      const c = { latitude: coords.latitude, longitude: coords.longitude };
      const cell = `${c.latitude.toFixed(2)},${c.longitude.toFixed(2)}`;
      if (cell === state.lastCell) return;
      state.lastCell = cell;
      refreshAt(c, await reverseResolveLocation(c));
    },
    () => {
      els.locationStatus.textContent = 'Live location permission was unavailable.';
      els.liveToggle.checked = false;
      localStorage.setItem('swasthyaLiveAwareness', 'off');
    },
    { enableHighAccuracy: false, timeout: 12000, maximumAge: 180000 },
  );
}
function stopLiveAwareness() {
  if (state.watchId != null) navigator.geolocation.clearWatch(state.watchId);
  state.watchId = null;
  localStorage.setItem('swasthyaLiveAwareness', 'off');
  els.locationStatus.textContent = 'Live updates are off.';
}

async function setNotifications(enabled) {
  if (!enabled) {
    localStorage.setItem('swasthyaNotifications', 'off');
    els.notificationStatus.textContent = 'Notifications are off.';
    return;
  }
  if (!('Notification' in window)) {
    els.notificationToggle.checked = false;
    els.notificationStatus.textContent = 'This browser does not support website notifications.';
    return;
  }
  if ((await Notification.requestPermission()) === 'granted') {
    localStorage.setItem('swasthyaNotifications', 'on');
    els.notificationStatus.textContent = 'Notifications are on while this tab is open.';
    maybeNotify(deriveContext());
  } else {
    els.notificationToggle.checked = false;
    localStorage.setItem('swasthyaNotifications', 'off');
    els.notificationStatus.textContent = 'Notification permission was not granted.';
  }
}

els.radius.addEventListener('input', () => {
  els.radiusValue.textContent = els.radius.value;
  els.radiusMetric.textContent = `${els.radius.value} km`;
  renderAll();
});
els.locateButton.addEventListener('click', useBrowserLocation);
els.location.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') refreshFromPlace();
});
els.location.addEventListener('change', refreshFromPlace);
els.liveToggle.addEventListener('change', () =>
  els.liveToggle.checked ? startLiveAwareness() : stopLiveAwareness(),
);
els.notificationToggle.addEventListener('change', () => setNotifications(els.notificationToggle.checked));

els.layerChips.addEventListener('click', (e) => {
  const b = e.target.closest('[data-layer]');
  if (!b) return;
  state.wx.layer = b.dataset.layer;
  renderExplorer();
});
els.wxTiles.addEventListener('click', (e) => {
  const b = e.target.closest('[data-layer]');
  if (!b) return;
  state.wx.layer = b.dataset.layer;
  renderExplorer();
});
els.timeChips.addEventListener('click', (e) => {
  const b = e.target.closest('[data-offset]');
  if (!b) return;
  stopWxPlay();
  setWxOffset(b.dataset.offset);
});
els.hourSlider.addEventListener('input', () => {
  stopWxPlay();
  setWxOffset(els.hourSlider.value);
});
els.wxPlay.addEventListener('click', toggleWxPlay);
els.planDay.addEventListener('click', (e) => {
  const b = e.target.closest('[data-jump]');
  if (!b) return;
  stopWxPlay();
  state.wx.layer = 'rain';
  setWxOffset(b.dataset.jump);
});
els.wxChart.addEventListener('click', (e) => {
  const r = els.wxChart.getBoundingClientRect();
  if (!r.width) return;
  stopWxPlay();
  setWxOffset(Math.round(((e.clientX - r.left) / r.width) * wxMaxOffset()));
});
els.storyPlay.addEventListener('click', toggleStoryPlay);
function storyClick(e) {
  const step = e.target.closest('[data-step]');
  if (step) return selectStory(state.story.index + Number(step.dataset.step));
  const ex = e.target.closest('[data-explore]');
  if (ex) {
    state.wx.layer = ex.dataset.explore;
    renderExplorer();
    document.querySelector('#weather-explorer').scrollIntoView({ behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
    return;
  }
  const f = e.target.closest('[data-filter]');
  if (f) {
    state.story.filter = f.dataset.filter;
    const first = visibleStories()[0];
    if (first && state.story.list[state.story.index]?.scope !== state.story.filter && state.story.filter !== 'all') state.story.index = first.n - 1;
    renderStoryViews();
    return;
  }
  const s = e.target.closest('[data-story]');
  if (s) {
    selectStory(s.dataset.story);
    if (s.classList.contains('thread-card') && window.innerWidth < 900)
      els.storySpotlight.scrollIntoView({ behavior: REDUCED_MOTION ? 'auto' : 'smooth', block: 'start' });
  }
}
[els.storySpotlight, els.reachMap, els.scopeChips, els.threadList].forEach((el) => el.addEventListener('click', storyClick));
els.reachMap.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    storyClick(e);
  }
});
document.querySelector('#briefing').addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea')) return;
  if (e.key === 'ArrowRight') selectStory(state.story.index + 1);
  if (e.key === 'ArrowLeft') selectStory(state.story.index - 1);
});
setInterval(renderSync, 60000);
let lastChartWidth = 0;
window.addEventListener('resize', () => {
  const w = chartWidth();
  if (w === lastChartWidth) return;
  lastChartWidth = w;
  renderExplorer();
});

(async function init() {
  els.radiusValue.textContent = els.radius.value;
  els.radiusMetric.textContent = `${els.radius.value} km`;
  updateNearbyLinks();
  els.notificationToggle.checked =
    localStorage.getItem('swasthyaNotifications') === 'on' &&
    'Notification' in window &&
    Notification.permission === 'granted';
  if (els.notificationToggle.checked)
    els.notificationStatus.textContent = 'Notifications are on while this tab is open.';
  await loadStaticIntelligence();
  renderAll();
  await refreshFromPlace();
  if (localStorage.getItem('swasthyaLiveAwareness') === 'on') {
    els.liveToggle.checked = true;
    startLiveAwareness();
  }
})();
