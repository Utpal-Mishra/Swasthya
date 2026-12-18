# Swasthya project brief

*Revised 18 December 2026: scope narrowed to Ireland, local public-health and environmental alerts.*

## 1. Purpose

Help people in Ireland answer: **what is happening around me, does it matter, and what should I do?** Swasthya combines official warnings and surveillance with the current weather and air quality, matched to the user's county or wastewater catchment, and says plainly how current each piece of information is.

Swasthya raises awareness. It is not a diagnostic, clinical or contact-tracing tool.

## 2. Who it is for

First users to learn from: parents, people with asthma or other respiratory conditions, carers, and GPs or pharmacists in Cork. The goal before building more is to talk to about ten of them and learn which signals they would actually act on.

## 3. In scope

- Met Éireann weather warnings (via MeteoAlarm)
- Air quality and current weather (Open-Meteo, modelled; EPA Ireland for detail)
- HPSC SARS-CoV-2 wastewater surveillance by catchment
- HPSC national surveillance reports, ECDC EU/EEA updates, WHO Disease Outbreak News
- Later, if sources allow: boil-water notices, bathing-water quality, flood and environmental incidents

## 4. Out of scope (frozen, see `archive/`)

- Personal health data of any kind: wearables, Health Connect, mood, symptom or condition check-ins
- Countries other than Ireland (US and UK feeds archived)
- Diagnosis, individual risk scores, contact tracing

## 5. Trust requirements

These are gates, not aspirations. A feature that cannot meet them does not ship.

1. Every signal shows the date its source published or sampled it.
2. Freshness limits are defined once (`data/freshness-rules.json`). Stale signals are labelled, never headline, never alert.
3. A source that fails or stops advancing is visible on the site and raises a CI failure or a tracking issue.
4. Official geography is preserved; a county warning or catchment result is never shown as a street-level case.
5. Freshness and matching logic is covered by tests that run in CI.

## 6. Success measures

- Zero stale items shown as current (checked by tests and the source-health job)
- All sources green or explicitly explained on the Data sources table
- Ten user conversations completed before new features
- Later: weekly digest subscribers as the main usage number

## 7. Current state (December 2026)

Static site on GitHub Pages with scheduled Python fetchers in GitHub Actions; no server and no user accounts. Browser notifications work only while the tab is open. See `docs/roadmap.md` for what comes next.
