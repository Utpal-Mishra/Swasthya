/* Swasthya weather explorer: parameter definitions and pure helpers.
   No DOM access, so the same code runs in the browser (window.SwasthyaWeather)
   and in Node tests (require('./weather.js')). Values come from Open-Meteo's
   hourly model forecast, which is modelled guidance, not an official warning. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SwasthyaWeather = api;
})(typeof self !== 'undefined' ? self : this, function () {
  /**
   * Each layer the explorer can show. key is the Open-Meteo hourly field
   * (source 'weather' or 'air'); scale gives the colour ramp's ends.
   */
  const LAYERS = [
    {
      id: 'temperature',
      label: 'Temperature',
      key: 'temperature_2m',
      alt: 'apparent_temperature',
      altLabel: 'feels like',
      source: 'weather',
      unit: '°C',
      digits: 0,
      scale: [-5, 25],
      colours: ['#5b7cfa', '#52c7d9', '#52d98d', '#e5b85c', '#ff7d7d'],
    },
    {
      id: 'rain',
      label: 'Rain',
      key: 'precipitation_probability',
      alt: 'precipitation',
      altLabel: 'mm in the hour',
      source: 'weather',
      unit: '%',
      digits: 0,
      scale: [0, 100],
      colours: ['#1b3a4d', '#3a7cc4', '#79bdf2'],
      bars: true,
    },
    {
      id: 'wind',
      label: 'Wind & gusts',
      key: 'wind_speed_10m',
      alt: 'wind_gusts_10m',
      altLabel: 'gusts',
      source: 'weather',
      unit: 'km/h',
      digits: 0,
      scale: [0, 90],
      colours: ['#52d98d', '#e5b85c', '#ff9b5c', '#ff7d7d', '#b39cff'],
    },
    {
      id: 'pressure',
      label: 'Pressure',
      key: 'pressure_msl',
      source: 'weather',
      unit: 'hPa',
      digits: 0,
      scale: [970, 1040],
      colours: ['#b39cff', '#79bdf2', '#52d98d'],
    },
    {
      id: 'humidity',
      label: 'Humidity',
      key: 'relative_humidity_2m',
      alt: 'dew_point_2m',
      altLabel: 'dew point °C',
      source: 'weather',
      unit: '%',
      digits: 0,
      scale: [30, 100],
      colours: ['#e5b85c', '#52d98d', '#79bdf2'],
    },
    {
      id: 'uv',
      label: 'UV index',
      key: 'uv_index',
      source: 'weather',
      unit: '',
      digits: 1,
      scale: [0, 11],
      colours: ['#52d98d', '#e5b85c', '#ff9b5c', '#ff7d7d', '#b39cff'],
    },
    {
      id: 'air',
      label: 'Air quality',
      key: 'european_aqi',
      alt: 'pm2_5',
      altLabel: 'PM2.5 µg/m³',
      source: 'air',
      unit: 'AQI',
      digits: 0,
      scale: [0, 100],
      colours: ['#52d98d', '#e5b85c', '#ff9b5c', '#ff7d7d', '#b39cff'],
    },
    {
      id: 'pollen',
      label: 'Pollen',
      key: 'grass_pollen',
      alt: 'birch_pollen',
      altLabel: 'birch',
      source: 'air',
      unit: 'grains/m³',
      digits: 0,
      scale: [0, 150],
      colours: ['#52d98d', '#e5b85c', '#ff9b5c', '#ff7d7d'],
    },
  ];

  const WEATHER_HOURLY = [
    'temperature_2m',
    'apparent_temperature',
    'relative_humidity_2m',
    'dew_point_2m',
    'precipitation_probability',
    'precipitation',
    'weather_code',
    'pressure_msl',
    'cloud_cover',
    'visibility',
    'wind_speed_10m',
    'wind_gusts_10m',
    'wind_direction_10m',
    'uv_index',
    'is_day',
  ];
  const AIR_HOURLY = ['european_aqi', 'pm2_5', 'pm10', 'nitrogen_dioxide', 'ozone', 'grass_pollen', 'birch_pollen', 'alder_pollen'];

  const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

  /** Compass point the wind blows FROM, e.g. 225 -> 'SW'. */
  function compass(deg) {
    if (deg == null || !Number.isFinite(Number(deg))) return '—';
    const d = ((Number(deg) % 360) + 360) % 360;
    return COMPASS[Math.round(d / 22.5) % 16];
  }

  /** Index of the hour that matches an ISO local time ("2026-12-21T12:45"), or 0. */
  function hourIndex(times, target) {
    if (!times || !times.length || !target) return 0;
    const key = String(target).slice(0, 13);
    const idx = times.findIndex((t) => String(t).slice(0, 13) === key);
    return idx < 0 ? 0 : idx;
  }

  /** Change in sea-level pressure over the 3 hours to idx, with a plain label. */
  function pressureTrend(series, idx) {
    if (!series || idx < 3 || series[idx] == null || series[idx - 3] == null) return { delta: null, label: 'Trend unknown' };
    const delta = series[idx] - series[idx - 3];
    let label = 'Steady';
    if (delta <= -6) label = 'Falling fast';
    else if (delta <= -1.5) label = 'Falling';
    else if (delta >= 6) label = 'Rising fast';
    else if (delta >= 1.5) label = 'Rising';
    return { delta, label };
  }

  function uvBand(uv) {
    if (uv == null || !Number.isFinite(uv)) return 'Unavailable';
    if (uv < 3) return 'Low';
    if (uv < 6) return 'Moderate';
    if (uv < 8) return 'High';
    if (uv < 11) return 'Very high';
    return 'Extreme';
  }

  /** Approximate grass/birch pollen bands in grains per cubic metre. */
  function pollenBand(value) {
    if (value == null || !Number.isFinite(value)) return 'Not in season';
    if (value < 10) return 'Low';
    if (value < 50) return 'Moderate';
    if (value < 150) return 'High';
    return 'Very high';
  }

  function aqiBand(aqi) {
    if (aqi == null || !Number.isFinite(aqi)) return 'Unavailable';
    if (aqi <= 20) return 'Good';
    if (aqi <= 40) return 'Fair';
    if (aqi <= 60) return 'Moderate';
    if (aqi <= 80) return 'Poor';
    if (aqi <= 100) return 'Very poor';
    return 'Extremely poor';
  }

  /** A short, practical health note for one layer at one hour. v = values at that hour. */
  function healthNote(layerId, v) {
    switch (layerId) {
      case 'temperature': {
        const f = v.apparent_temperature ?? v.temperature_2m;
        if (f == null) return '';
        if (f <= 0) return 'Freezing feel: icy footpaths are likely. Check on older neighbours and keep homes heated.';
        if (f <= 5) return 'Cold feel: layers, hat and gloves. Cold air can tighten airways for people with asthma.';
        if (f >= 27) return 'Hot feel: drink water regularly and avoid strenuous activity in the afternoon.';
        return 'Comfortable range for most people.';
      }
      case 'rain': {
        const p = v.precipitation ?? 0;
        if (p >= 4) return 'Heavy rain in this hour: surface flooding and spray on roads. Allow extra travel time.';
        if ((v.precipitation_probability ?? 0) >= 60) return 'Rain is likely. Wet surfaces raise the risk of slips and falls.';
        return 'Mostly dry spell expected.';
      }
      case 'wind': {
        const g = v.wind_gusts_10m ?? 0;
        if (g >= 80) return 'Damaging gusts possible: avoid coasts and exposed routes, and secure loose objects.';
        if (g >= 55) return 'Strong gusts: take care cycling and on high or exposed roads.';
        return 'No notable wind concern.';
      }
      case 'pressure': {
        const t = v.trend || {};
        if (t.label === 'Falling fast') return 'Pressure falling fast: unsettled, windier weather is on the way.';
        if (t.label === 'Falling') return 'Pressure falling: conditions may turn more unsettled.';
        if (t.label && t.label.startsWith('Rising')) return 'Pressure rising: weather is settling.';
        return 'Pressure steady.';
      }
      case 'humidity': {
        const h = v.relative_humidity_2m;
        const t = v.temperature_2m;
        if (h == null) return '';
        if (h >= 90 && t != null && t <= 8) return 'Cold and damp: ventilate rooms briefly to limit indoor mould, which can aggravate asthma.';
        if (h >= 90) return 'Very humid air: fog and condensation are likely.';
        if (h <= 40) return 'Dry air: can irritate eyes, skin and throat.';
        return 'Comfortable humidity.';
      }
      case 'uv': {
        const b = uvBand(v.uv_index);
        if (b === 'Low' || b === 'Unavailable') return 'No sun protection needed for most people.';
        if (b === 'Moderate') return 'Use sunscreen and a hat around midday, even when it is cloudy.';
        return 'Seek shade around midday, and cover up with sunscreen, a hat and sunglasses.';
      }
      case 'air': {
        const b = aqiBand(v.european_aqi);
        if (['Good', 'Fair', 'Unavailable'].includes(b)) return 'Air quality is fine for outdoor activity.';
        if (b === 'Moderate') return 'Sensitive groups may consider shorter outdoor exercise.';
        return 'Sensitive groups should reduce prolonged outdoor exertion. Check EPA monitoring on airquality.ie.';
      }
      case 'pollen': {
        const b = pollenBand(v.grass_pollen);
        if (b === 'Not in season') return 'Grass pollen is not being forecast now. The Irish season runs roughly May to August.';
        if (b === 'Low') return 'Low pollen: most hay-fever sufferers will be comfortable.';
        return 'Raised pollen: hay-fever and asthma sufferers should keep medication to hand.';
      }
      default:
        return '';
    }
  }

  /** The next N hours of a series from idx, preserving nulls. */
  function window_(series, idx, hours) {
    if (!series) return [];
    return series.slice(idx, idx + hours);
  }

  /** A one-line, plain summary of the next 72 hours. */
  function outlook(hourly, idx, hours = 72) {
    if (!hourly || !hourly.time) return null;
    const t = window_(hourly.temperature_2m, idx, hours).filter((x) => x != null);
    const rain = window_(hourly.precipitation, idx, hours).filter((x) => x != null);
    const gusts = window_(hourly.wind_gusts_10m, idx, hours);
    const times = window_(hourly.time, idx, hours);
    if (!t.length) return null;
    let gIdx = -1;
    gusts.forEach((g, i) => {
      if (g != null && (gIdx < 0 || g > gusts[gIdx])) gIdx = i;
    });
    return {
      hours: times.length,
      min: Math.min(...t),
      max: Math.max(...t),
      rainTotal: rain.reduce((a, b) => a + b, 0),
      maxGust: gIdx >= 0 ? gusts[gIdx] : null,
      maxGustTime: gIdx >= 0 ? times[gIdx] : null,
    };
  }

  /** Map a value onto a colour ramp. Returns an index-weighted colour string. */
  function colourFor(layer, value) {
    if (value == null || !Number.isFinite(value)) return '#3a4a43';
    const [lo, hi] = layer.scale;
    const t = Math.min(1, Math.max(0, (value - lo) / (hi - lo)));
    const stops = layer.colours;
    const pos = t * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(pos));
    return mix(stops[i], stops[i + 1], pos - i);
  }
  function mix(a, b, t) {
    const pa = [1, 3, 5].map((k) => parseInt(a.slice(k, k + 2), 16));
    const pb = [1, 3, 5].map((k) => parseInt(b.slice(k, k + 2), 16));
    return `#${pa
      .map((x, k) => Math.round(x + (pb[k] - x) * t)
        .toString(16)
        .padStart(2, '0'))
      .join('')}`;
  }

  /** Next run of a GitHub Actions cron like "7 * * * *" (minute, every N hours). UTC. */
  function nextRun(minute, everyHours, now = new Date()) {
    const d = new Date(now.getTime());
    d.setUTCSeconds(0, 0);
    d.setUTCMinutes(minute);
    while (d <= now || d.getUTCHours() % everyHours !== 0) d.setUTCHours(d.getUTCHours() + 1);
    return d;
  }


  /* ---------- plan your day: practical guidance from the hourly forecast ---------- */

  const hh = (iso) => String(iso || '').slice(11, 16);
  const at = (h, k, i) => (h[k] && h[k][i] != null ? Number(h[k][i]) : null);

  /** How pleasant one hour is to be outside, 0 (avoid) to 100 (ideal). */
  function outdoorScore(h, i) {
    let s = 100;
    const prob = at(h, 'precipitation_probability', i) ?? 0;
    const mm = at(h, 'precipitation', i) ?? 0;
    const gust = at(h, 'wind_gusts_10m', i) ?? 0;
    const feel = at(h, 'apparent_temperature', i) ?? at(h, 'temperature_2m', i) ?? 10;
    s -= prob * 0.45 + Math.min(mm, 5) * 9;
    s -= Math.max(0, gust - 30) * 0.9;
    s -= Math.max(0, 6 - feel) * 3 + Math.max(0, feel - 24) * 3;
    return Math.max(0, Math.round(s));
  }

  /** Best two-hour daylight windows in the next `hours`, best first, never overlapping. */
  function bestWindows(h, idx, hours = 36, count = 2) {
    if (!h || !h.time) return [];
    const cands = [];
    for (let i = idx; i < Math.min(h.time.length - 1, idx + hours); i += 1) {
      if (at(h, 'is_day', i) !== 1 || at(h, 'is_day', i + 1) !== 1) continue;
      const score = Math.round((outdoorScore(h, i) + outdoorScore(h, i + 1)) / 2);
      cands.push({ start: h.time[i], end: h.time[i + 1].slice(0, 11) + String(Number(hh(h.time[i + 1]).slice(0, 2)) + 1).padStart(2, '0') + ':00', i, score });
    }
    cands.sort((a, b) => b.score - a.score || a.i - b.i);
    const out = [];
    for (const c of cands) {
      if (out.length >= count) break;
      if (out.some((o) => Math.abs(o.i - c.i) < 3)) continue;
      const feel = at(h, 'apparent_temperature', c.i);
      const prob = Math.max(at(h, 'precipitation_probability', c.i) ?? 0, at(h, 'precipitation_probability', c.i + 1) ?? 0);
      const gust = Math.max(at(h, 'wind_gusts_10m', c.i) ?? 0, at(h, 'wind_gusts_10m', c.i + 1) ?? 0);
      out.push({ ...c, why: `${prob}% rain chance · gusts ${Math.round(gust)} km/h · feels ${Math.round(feel ?? 0)}°C` });
    }
    return out;
  }

  /** First hour in the next `hours` where untreated paths may ice: near-freezing and wet or damp. */
  function iceRisk(h, idx, hours = 24) {
    if (!h || !h.time) return null;
    for (let i = idx; i < Math.min(h.time.length, idx + hours); i += 1) {
      const t = at(h, 'temperature_2m', i);
      if (t == null || t > 1) continue;
      const wetBefore = [0, 1, 2, 3, 4, 5, 6].some((k) => (at(h, 'precipitation', i - k) ?? 0) > 0);
      const damp = (at(h, 'relative_humidity_2m', i) ?? 0) >= 90;
      if (t <= 0 || wetBefore || damp) {
        let min = t;
        for (let j = i; j < Math.min(h.time.length, idx + hours); j += 1) min = Math.min(min, at(h, 'temperature_2m', j) ?? min);
        return { time: h.time[i], min, reason: wetBefore ? 'wet surfaces then freezing' : damp ? 'damp air near freezing' : 'sub-zero temperatures' };
      }
    }
    return null;
  }

  /** Conditions for the next morning (07-09) and evening (17-19) commute. */
  function commutes(h, idx) {
    if (!h || !h.time) return [];
    const out = [];
    for (const [label, from, to] of [
      ['Morning commute', 7, 9],
      ['Evening commute', 17, 19],
    ]) {
      const hrs = [];
      for (let i = idx; i < Math.min(h.time.length, idx + 36); i += 1) {
        const hr = Number(hh(h.time[i]).slice(0, 2));
        if (hr >= from && hr < to) hrs.push(i);
        else if (hrs.length) break;
      }
      if (!hrs.length) continue;
      const prob = Math.max(...hrs.map((i) => at(h, 'precipitation_probability', i) ?? 0));
      const mm = hrs.reduce((a, i) => a + (at(h, 'precipitation', i) ?? 0), 0);
      const gust = Math.max(...hrs.map((i) => at(h, 'wind_gusts_10m', i) ?? 0));
      const feel = Math.min(...hrs.map((i) => at(h, 'apparent_temperature', i) ?? 99));
      const dark = hrs.some((i) => at(h, 'is_day', i) === 0);
      let verdict = 'Good';
      if (prob >= 60 || mm >= 2 || gust >= 55) verdict = 'Tricky';
      else if (prob >= 35 || gust >= 40 || feel <= 0) verdict = 'Fair';
      const notes = [];
      if (prob >= 35) notes.push(`${prob}% rain chance`);
      if (gust >= 40) notes.push(`gusts ${Math.round(gust)} km/h`);
      if (feel <= 2) notes.push(`feels ${Math.round(feel)}°C`);
      if (dark) notes.push('in the dark');
      out.push({ label, day: h.time[hrs[0]].slice(0, 10), from: hh(h.time[hrs[0]]), verdict, notes: notes.length ? notes : ['dry and calm'] });
    }
    return out;
  }

  /** Short "bring or wear" list for the daylight hours of the next 12 hours. */
  function whatToBring(h, idx, daily) {
    if (!h || !h.time) return [];
    const end = Math.min(h.time.length, idx + 12);
    const items = [];
    let prob = 0;
    let feel = 99;
    let uv = 0;
    let gust = 0;
    for (let i = idx; i < end; i += 1) {
      prob = Math.max(prob, at(h, 'precipitation_probability', i) ?? 0);
      feel = Math.min(feel, at(h, 'apparent_temperature', i) ?? 99);
      uv = Math.max(uv, at(h, 'uv_index', i) ?? 0);
      gust = Math.max(gust, at(h, 'wind_gusts_10m', i) ?? 0);
    }
    if (prob >= 50) items.push(gust >= 50 ? ['🧥', 'Waterproof jacket', 'too gusty for an umbrella'] : ['☂️', 'Umbrella', `up to ${prob}% rain chance`]);
    if (feel <= 5) items.push(['🧣', 'Warm layers, hat and gloves', `feels as low as ${Math.round(feel)}°C`]);
    if (uv >= 3) items.push(['🧴', 'Sunscreen', `UV up to ${uv.toFixed(1)}`]);
    const day = daily && daily.time ? daily.time.indexOf(String(h.time[idx]).slice(0, 10)) : -1;
    const sunset = day >= 0 && daily.sunset ? hh(daily.sunset[day]) : '';
    if (sunset) items.push(['🔦', 'Something reflective after dark', `sunset at ${sunset}`]);
    if (!items.length) items.push(['👟', 'Nothing special', 'a settled spell']);
    return items.map(([icon, label, why]) => ({ icon, label, why }));
  }

  /** Can washing dry outside today? Needs 4+ dry daylight hours with a breeze and not-saturated air. */
  function dryingOutlook(h, idx) {
    if (!h || !h.time) return null;
    const today = String(h.time[idx]).slice(0, 10);
    let run = 0;
    let best = 0;
    let bestStart = null;
    let start = null;
    for (let i = idx; i < h.time.length && String(h.time[i]).slice(0, 10) === today; i += 1) {
      const ok =
        at(h, 'is_day', i) === 1 &&
        (at(h, 'precipitation_probability', i) ?? 100) < 30 &&
        (at(h, 'precipitation', i) ?? 1) === 0 &&
        (at(h, 'relative_humidity_2m', i) ?? 100) < 88 &&
        (at(h, 'wind_speed_10m', i) ?? 0) >= 8;
      if (ok) {
        if (!run) start = h.time[i];
        run += 1;
        if (run > best) {
          best = run;
          bestStart = start;
        }
      } else run = 0;
    }
    if (best >= 4) return { verdict: 'Good', detail: `${best} dry, breezy hours from ${hh(bestStart)}` };
    if (best >= 2) return { verdict: 'Possible', detail: `only ${best} dry hours from ${hh(bestStart)}, bring it in early` };
    return { verdict: 'Dry indoors', detail: 'too wet, damp or still today. Ventilate the room to limit indoor damp and mould' };
  }

  return {
    LAYERS,
    WEATHER_HOURLY,
    AIR_HOURLY,
    compass,
    hourIndex,
    pressureTrend,
    uvBand,
    pollenBand,
    aqiBand,
    healthNote,
    outlook,
    colourFor,
    nextRun,
    outdoorScore,
    bestWindows,
    iceRisk,
    commutes,
    whatToBring,
    dryingOutlook,
  };
});
