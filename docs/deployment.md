# Deployment

Swasthya is a static site on GitHub Pages, refreshed by scheduled GitHub Actions. There is no server.

## Workflows

| Workflow | Trigger | What it does |
|---|---|---|
| `update-public-health.yml` | Every 6 hours, manual, or a change to the fetchers | Runs `fetch_public_health.py` (WHO, ECDC, HPSC reports) and `fetch_hpsc_wastewater.py`, commits `data/`, then runs `check_source_health.py`. A failing source fails the job; a stale source opens or updates the **Data source health** issue. |
| `update-weather-alerts.yml` | Hourly | Runs `fetch_weather_alerts.py` (Met Éireann via MeteoAlarm). Fails if the feed cannot be read. |
| `pages.yml` | Push to main, or after either refresh workflow | Builds `_site` with `scripts/build_site.sh` (public files only) and deploys it. |
| `ci.yml` | Pull requests and pushes to main | JS syntax, `node --test`, `pytest`, and a check that the site build contains no scripts or archive files. |

## Run locally

```bash
pip install -r requirements-dev.txt
python scripts/fetch_public_health.py        # needs network access to WHO, ECDC, HPSC
python scripts/fetch_hpsc_wastewater.py
python scripts/fetch_weather_alerts.py
python scripts/check_source_health.py
bash scripts/build_site.sh _site && python -m http.server -d _site 8000
```

## Changing a freshness limit

Edit `data/freshness-rules.json`. The site, the health check and the tests all read it. If you change the wastewater rule, update `DEFAULT_RULES` in `signals.js` too (a test checks they match).
