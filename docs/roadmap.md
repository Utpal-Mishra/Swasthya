# Swasthya roadmap

*Revised 18 December 2026 after the refocus on Ireland local alerts.*

## Done: trust foundation (December 2026)

- Scope narrowed to Ireland; My Health, wearables, check-ins and US/UK feeds archived
- Shared freshness rules; stale wastewater can no longer be the headline or trigger alerts
- Every signal shows when it was last updated
- WHO ingestion restored (the old API endpoint started returning an empty list in September 2026)
- Fetchers record their status; the site shows a Data sources table; failures turn CI red and staleness opens an issue
- Met Éireann warnings added (from PR 18), hourly
- Tests for freshness, matching, parsing and source health in CI
- MIT licence; Pages serves only the public site; Streamlit demo removed

## Next: learn from users (January–February 2027)

1. Talk to ten potential users in Cork (parents, people with asthma, carers, GPs, pharmacists). Ask which signals they would act on and how they want to hear about them.
2. Decide the next source from what they say. Candidates: Uisce Éireann boil-water notices, EPA air-quality stations, bathing-water and flood alerts.

## Then: a reason to come back

3. Weekly email digest per county ("Cork this week: 2 things worth knowing"). Track subscribers as the main usage measure.
4. Optional push notifications that work after the tab closes (needs a small backend or a push service).

## Later, only if the above works

5. Source and methodology page per signal
6. Accessibility review (WCAG 2.1 AA)
7. Re-test the original evening-rain weather case against Met Éireann observations
8. Consider other countries, one at a time, each meeting the same trust gates

## Not planned

Personal health data (wearables, check-ins, mood). Reopening it would mean a different, regulated product; see `archive/README.md`.
