"""Tests for the scheduled fetchers: parsing, dates and loud failure."""
import json
from datetime import datetime, timezone
from pathlib import Path

import pytest

import check_source_health
import fetch_public_health as fph
import fetch_weather_alerts as fwa
import source_status

FIX = Path(__file__).parent / "fixtures"
ROOT = Path(__file__).resolve().parents[1]
RULES = json.loads((ROOT / "data" / "freshness-rules.json").read_text())


# --- WHO -------------------------------------------------------------------

def test_who_payload_parses_titles_dates_links_and_countries():
    payload = json.loads((FIX / "who-don-api.json").read_text())
    items = fph.who_items_from_payload(payload)
    assert [i["title"] for i in items] == ["Mpox clade Ia, Germany", "Yellow fever - WHO African Region"]
    first = items[0]
    assert first["source"] == "WHO"
    assert first["countries"] == ["DE"]
    assert first["published_at"] == "2026-12-18T19:00:00Z"
    assert first["url"] == "https://www.who.int/emergencies/disease-outbreak-news/item/2026-DON633"


def test_who_empty_payload_is_an_error_not_silence():
    # The old endpoint answered 200 with {"value": []}; that must never pass as success.
    with pytest.raises(ValueError):
        fph.who_items_from_payload({"value": []})
    with pytest.raises(ValueError):
        fph.who_items_from_payload({})


def test_unparseable_dates_are_not_turned_into_now():
    assert fph.parse_date("") is None
    assert fph.parse_date("sometime soon") is None
    assert fph.parse_date("17 December 2026") == "2026-12-17T00:00:00Z"


def test_undated_items_are_dropped_as_not_fresh():
    assert not fph.keep_fresh({"source_kind": "national_surveillance", "published_at": None})


# --- Met Éireann warnings ----------------------------------------------------

def test_meteoalarm_feed_parses_and_deduplicates():
    now = datetime(2026, 12, 18, 20, 0, tzinfo=timezone.utc)
    items = fwa.parse_feed((FIX / "meteoalarm-ireland.xml").read_bytes(), now=now)
    areas = [i["area"] for i in items]
    assert len(areas) == len(set((i["event"], i["area"]) for i in items)), "duplicate geocode entries must collapse"
    wind = next(i for i in items if i["area"] == "Waterford, Wexford")
    assert wind["colour"] == "yellow" and wind["hazard"] == "Wind" and wind["severity"] == "moderate"
    assert wind["areas"] == ["Waterford", "Wexford"]
    assert wind["expires"] == "2026-12-18T23:00:00Z"
    assert all(i["country_code"] == "IE" for i in items)


def test_meteoalarm_drops_expired_warnings():
    later = datetime(2026, 12, 18, 23, 30, tzinfo=timezone.utc)
    items = fwa.parse_feed((FIX / "meteoalarm-ireland.xml").read_bytes(), now=later)
    assert all(i["area"] != "Waterford, Wexford" for i in items)


def test_meteoalarm_rejects_non_feed():
    with pytest.raises(Exception):
        fwa.parse_feed(b"<html><body>error</body></html>")


# --- Source status and health ----------------------------------------------

def test_failed_run_keeps_last_good_dates(tmp_path):
    path = tmp_path / "status.json"
    source_status.record("who", label="WHO", ok=True, count=5, latest="2026-12-18T19:00:00Z", url="u", path=path)
    good = json.loads(path.read_text())["sources"]["who"]
    source_status.record("who", label="WHO", ok=False, count=0, latest=None, url="u", error="HTTP 500", path=path)
    bad = json.loads(path.read_text())["sources"]["who"]
    assert bad["ok"] is False and bad["error"] == "HTTP 500"
    assert bad["latest"] == "2026-12-18T19:00:00Z"
    assert bad["last_success_at"] == good["last_success_at"]


def test_zero_records_counts_as_failure(tmp_path):
    path = tmp_path / "status.json"
    entry = source_status.record("ecdc", label="ECDC", ok=True, count=0, latest=None, url="u", path=path)
    assert entry["ok"] is False and entry["error"]


def _status(now, **sources):
    return {"generated_at": now.isoformat(), "sources": sources}


def test_health_check_levels():
    now = datetime(2026, 12, 18, 22, 0, tzinfo=timezone.utc)
    status = _status(
        now,
        who={"label": "WHO", "ok": True, "latest": "2026-12-18T19:00:00Z"},
        ecdc={"label": "ECDC", "ok": False, "latest": "2026-12-01T00:00:00Z", "error": "timeout"},
        hpsc={"label": "HPSC", "ok": True, "latest": "2026-12-17T00:00:00Z"},
        hpsc_wastewater={"label": "Wastewater", "ok": True, "latest": "2026-09-14"},
    )
    levels = {f["id"]: f["level"] for f in check_source_health.evaluate(status, RULES, now)}
    assert levels == {"who": "ok", "ecdc": "failing", "hpsc": "ok", "hpsc_wastewater": "stale"}


def test_health_check_flags_missing_or_old_status():
    now = datetime(2026, 12, 18, 22, 0, tzinfo=timezone.utc)
    old = {"generated_at": "2026-12-16T00:00:00Z", "sources": {}}
    findings = check_source_health.evaluate(old, RULES, now)
    assert any(f["id"] == "pipeline" and f["level"] == "failing" for f in findings)
    assert {f["id"] for f in findings if f["level"] == "failing"} >= {"pipeline", "who", "ecdc", "hpsc", "hpsc_wastewater"}


def test_health_check_exit_code(tmp_path):
    now = datetime.now(timezone.utc)
    rules = tmp_path / "rules.json"
    rules.write_text(json.dumps({"sources": {"who": {"warn_after_days": 21}}, "status_max_age_hours": 18}))
    status = tmp_path / "status.json"
    status.write_text(json.dumps(_status(now, who={"label": "WHO", "ok": True, "latest": now.isoformat()})))
    assert check_source_health.main(["--status", str(status), "--rules", str(rules)]) == 0
    status.write_text(json.dumps(_status(now, who={"label": "WHO", "ok": False, "error": "x"})))
    assert check_source_health.main(["--status", str(status), "--rules", str(rules)]) == 1


# --- Committed data -----------------------------------------------------------

@pytest.mark.parametrize("name", ["public-health.json", "ie-wastewater.json", "weather-alerts.json", "source-status.json", "freshness-rules.json"])
def test_committed_data_is_valid_json(name):
    json.loads((ROOT / "data" / name).read_text())


def test_every_item_has_a_date_and_https_source():
    for name in ["public-health.json", "ie-wastewater.json"]:
        for item in json.loads((ROOT / "data" / name).read_text())["items"]:
            assert item.get("published_at"), item["id"]
            assert str(item.get("url", "")).startswith("https://"), item["id"]
            if item.get("source_kind") == "wastewater_surveillance":
                assert item.get("sample_date"), item["id"]
