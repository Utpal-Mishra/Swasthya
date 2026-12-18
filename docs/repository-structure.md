# Repository structure

```
index.html, *.css         Public site (Ireland local alerts)
signals.js                Freshness and matching rules (pure functions, shared with tests)
app.js                    Site logic: loads data, fetches live weather/air, renders
data/                     JSON written by the fetchers, plus freshness-rules.json
scripts/                  Python fetchers, source-status recorder, health check, site build
tests/                    pytest (fetchers, health) and node:test (signals.js), with fixtures
docs/                     Brief, roadmap, deployment, data sources, architecture notes
archive/                  Frozen work (My Health, wearables, US/UK feeds); not built or deployed
.github/workflows/        CI, scheduled refreshes and Pages deploy
```

Only the files listed in `scripts/build_site.sh` are published to GitHub Pages.
