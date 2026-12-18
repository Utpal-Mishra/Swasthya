/* Swasthya · Ireland local public-health and environmental alerts.
   Depends on signals.js (window.SwasthyaSignals). */
const S = window.SwasthyaSignals;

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
};

const state = {
  coords: null,
  watchId: null,
  lastCell: null,
  place: 'Cork, Ireland',
  countryCode: 'IE',
  countryName: 'Ireland',
  county: 'Cork',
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
};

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
      'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,weather_code,wind_speed_10m',
    hourly: 'uv_index,precipitation_probability',
    forecast_days: '1',
    timezone: 'auto',
  });
  const airParams = new URLSearchParams({
    latitude,
    longitude,
    current: 'european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone',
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
  return c;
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
