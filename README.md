# Swasthya

**Local public-health and environmental alerts for Ireland.**

Live site: https://utpal-mishra.github.io/Swasthya/

Swasthya answers one question for a place in Ireland: *what is happening around me, does it matter, and what should I do?* It brings together official Met Éireann weather warnings, air quality, the weather right now, and HPSC, ECDC and WHO public-health surveillance, matched to your county or wastewater catchment.

It raises awareness. It does not diagnose, it does not trace contacts, and it never presents a county warning or a wastewater result as a street-level case.

## Trust rules

1. **Every signal is dated.** Each card shows the date the source published or sampled it, and the time Swasthya last checked.
2. **Old data never looks current.** Freshness limits live in [`data/freshness-rules.json`](data/freshness-rules.json). Wastewater older than 21 days (by sample date) is marked **STALE**, is never the headline, and never triggers an alert or notification.
3. **Sources fail loudly.** Each fetcher records what it got in `data/source-status.json`. The site shows a *Data sources* table, the scheduled job goes red when a source fails, and a **Data source health** issue opens when a source stops publishing.
4. **Official geography is kept.** Warnings keep their official county list; wastewater keeps its catchment.

## Sources

| Signal | Source | How often |
|---|---|---|
| Weather warnings | Met Éireann via the MeteoAlarm Atom feed | Hourly |
| SARS-CoV-2 in wastewater, by catchment | HPSC National Wastewater Surveillance Programme | Every 6 hours (HPSC publishes about every 4 weeks) |
| National surveillance reports | HPSC epidemiology reports | Every 6 hours |
| EU/EEA threats | ECDC RSS feeds | Every 6 hours |
| Global outbreaks | WHO Disease Outbreak News API | Every 6 hours |
| Weather now, air quality | Open-Meteo (modelled), fetched in the browser | On each visit |

## How it works

- `index.html`, `app.js`, `signals.js` and the CSS files are the static site. `signals.js` holds the freshness and matching rules as pure functions, shared with the tests.
- `weather.js` powers **Plan your day** (best two-hour windows to be outside, commute check, what to bring or wear, ice on paths, washing on the line) and the **weather explorer**: eight layers (temperature and feels-like, rain, wind and gusts, pressure trend, humidity and dew point, UV, air quality, pollen) over a 72-hour timeline, each with a short health note. All values are Open-Meteo model guidance, never presented as official warnings.
- `briefing.js` powers the **connected briefing**: it groups HPSC, ECDC, WHO and local wastewater items into one story per topic, ranks them by reach (near you, Ireland, Europe, world) and says what each means in Ireland. Stale items stay visible in a story's chain but never set its reach or make it current.
- `scripts/` holds the Python fetchers that GitHub Actions runs on a schedule. They write JSON into `data/` and commit it.
- `.github/workflows/pages.yml` publishes only the public files (built by `scripts/build_site.sh`) to GitHub Pages.

## Develop

```bash
pip install -r requirements-dev.txt
python -m pytest -q tests          # fetcher, freshness and source-health tests
node --test tests/*.test.js        # freshness and matching rules used by the site
bash scripts/build_site.sh _site && python -m http.server -d _site 8000
```

## Scope

Swasthya is deliberately narrow: Ireland, public and environmental signals only. The personal-health prototype (My Health, the Health Connect / Galaxy Watch companion, mood and wellbeing check-ins) and the US (CDC NWSS) and UK (UKHSA) feeds were frozen in December 2026 and moved to [`archive/`](archive/). See [`docs/project-brief.md`](docs/project-brief.md) and [`docs/roadmap.md`](docs/roadmap.md).

## Licence

MIT, see [LICENSE](LICENSE). Data stays under its publishers' terms: MeteoAlarm (CC BY 4.0 equivalent), HPSC, ECDC, WHO and Open-Meteo (CC BY 4.0).
