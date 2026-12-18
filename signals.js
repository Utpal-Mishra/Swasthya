/* Swasthya signal rules: freshness and location matching.
   Pure functions with no DOM access, so the same code runs in the browser
   (window.SwasthyaSignals) and in Node tests (require('./signals.js')). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SwasthyaSignals = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const DAY_MS = 86400000;

  // Fallback copy of data/freshness-rules.json, used only if that file fails to load.
  const DEFAULT_RULES = {
    signals: {
      wastewater_surveillance: { date_field: 'sample_date', current_days: 21, hide_days: 120 },
      national_surveillance: { date_field: 'published_at', current_days: 30, hide_days: 60 },
      default: { date_field: 'published_at', current_days: 30, hide_days: 45 },
    },
  };

  function parseDate(value) {
    if (!value) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function ageDays(value, now = new Date()) {
    const d = parseDate(value);
    if (!d) return Infinity;
    return Math.max(0, (now.getTime() - d.getTime()) / DAY_MS);
  }

  function ruleFor(item, rules = DEFAULT_RULES) {
    const table = (rules && rules.signals) || DEFAULT_RULES.signals;
    return table[item && item.source_kind] || table.default || DEFAULT_RULES.signals.default;
  }

  /**
   * Classify a signal by the age of the date it describes.
   * current: may drive the headline, alerts and notifications.
   * stale:   still listed, clearly labelled, never used as the main concern.
   * hidden:  too old to show at all, or undated.
   */
  function freshness(item, rules = DEFAULT_RULES, now = new Date()) {
    const rule = ruleFor(item, rules);
    const field = item && item[rule.date_field] ? rule.date_field : 'published_at';
    const date = item ? item[field] : null;
    const age = ageDays(date, now);
    let state = 'current';
    if (!Number.isFinite(age) || age > rule.hide_days) state = 'hidden';
    else if (age > rule.current_days) state = 'stale';
    return { state, ageDays: age, field, date, currentDays: rule.current_days };
  }

  function isCurrent(item, rules, now) {
    return freshness(item, rules, now).state === 'current';
  }

  function describeAge(days) {
    if (!Number.isFinite(days)) return 'date unknown';
    if (days < 1) return 'today';
    if (days < 2) return '1 day old';
    if (days < 14) return `${Math.floor(days)} days old`;
    return `${Math.floor(days / 7)} weeks old`;
  }

  function normaliseGeo(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9 ]/g, ' ')
      .replace(/\b(county|co|ireland|republic|city|borough|parish)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function haversineKm(a, b) {
    if (!a || !b) return null;
    const toRad = (x) => (x * Math.PI) / 180;
    const dLat = toRad(b.latitude - a.latitude);
    const dLon = toRad(b.longitude - a.longitude);
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  }

  function catchmentDistanceKm(item, coords) {
    const lat = Number(item.latitude);
    const lon = Number(item.longitude);
    if (!coords || item.latitude == null || item.longitude == null) return null;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return haversineKm(coords, { latitude: lat, longitude: lon });
  }

  /**
   * How well an HPSC wastewater catchment matches the user's location.
   * 5: geocoded catchment place inside the radius
   * 4: catchment named in the place the user chose
   * 3: same county
   * 0: no match
   * ctx = { countryCode, place, county, coords, radiusKm }
   */
  function wastewaterMatch(item, ctx) {
    if (!item || item.source_kind !== 'wastewater_surveillance' || ctx.countryCode !== 'IE') return 0;
    const distance = catchmentDistanceKm(item, ctx.coords);
    if (distance != null && item.coordinate_precision === 'place geocoder' && distance <= ctx.radiusKm) return 5;
    const place = normaliseGeo(ctx.place);
    const catchment = normaliseGeo(item.catchment);
    if (catchment && place && (place.includes(catchment) || catchment.includes(place))) return 4;
    const core = catchment
      .replace(/\b(north|south|lower|upper|regional|sewerage|scheme|wwtp)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (core.length >= 4 && place.includes(core)) return 4;
    const county = normaliseGeo(item.county);
    const userCounty = normaliseGeo(ctx.county);
    if (county && userCounty && (county === userCounty || userCounty.includes(county))) return 3;
    return 0;
  }

  /** True when an official warning's area names the user's county. */
  function warningCoversCounty(warning, county) {
    const want = normaliseGeo(county);
    if (!want) return false;
    const areas = (warning.areas && warning.areas.length ? warning.areas : [warning.area || '']).map(normaliseGeo);
    if (areas.some((a) => a === want)) return true;
    // Nationwide warnings name the country rather than counties.
    const raw = String(warning.area || '').trim();
    return /^ireland$/i.test(raw) || /\b(all|whole|entire) (of )?(ireland|country|counties)\b/i.test(raw);
  }

  function warningActive(warning, now = new Date()) {
    const expires = parseDate(warning.expires);
    return !expires || expires > now;
  }

  return {
    DEFAULT_RULES,
    ageDays,
    freshness,
    isCurrent,
    describeAge,
    normaliseGeo,
    haversineKm,
    catchmentDistanceKm,
    wastewaterMatch,
    warningCoversCounty,
    warningActive,
  };
});
