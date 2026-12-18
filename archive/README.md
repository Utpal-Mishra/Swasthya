# Archive (frozen December 2026)

These parts of Swasthya are kept for reference but are not built, tested or deployed. They were frozen when the project narrowed to local public-health and environmental alerts for Ireland.

| Folder | What it was | Why it is frozen |
|---|---|---|
| `my-health/` | The My Health page, wearable bridge, Health Connect / Galaxy Watch Android companion, wearable schema and example, mood and ADHD/epilepsy/stress check-ins | Personal health data brings GDPR special-category obligations and a possible EU medical-device question. Out of scope until the public-alerts product has users. |
| `international-feeds/` | CDC NWSS (US) and UKHSA (UK) fetchers, their cached data, and the multi-country provider registry | Ireland first: the trust foundation (freshness, tests, source health) has to hold for one country before more are added. |

The wearable half of PR 18 also stays on its branch `agent/weather-wearable-context-v2`. Its weather-warning half was carried into the main site, narrowed to Ireland.

To revive any of this, move it back, add it to `scripts/build_site.sh` and CI, and give it the same freshness rules and tests as the Irish sources.
