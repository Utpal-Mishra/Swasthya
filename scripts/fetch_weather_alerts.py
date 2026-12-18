#!/usr/bin/env python3
"""Fetch active official weather warnings for Ireland.

Source: MeteoAlarm (EUMETNET) Atom feed for Ireland, which republishes Met
Éireann's CAP warnings. Each warning keeps its official warning area
(counties); Swasthya never redraws it as the user's radius.

Adapted from PR 18, narrowed to Ireland and parsing the CAP fields directly
so each warning carries its area, onset and expiry.

Exit code is non-zero when the feed cannot be read, so a broken warning feed
fails the scheduled workflow loudly instead of leaving an old cache in place.
"""
from __future__ import annotations

import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree as ET

import requests

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "weather-alerts.json"
FEED_URL = "https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-ireland"
TIMEOUT = 20
UA = "Swasthya-weather-warning-cache/2.0 (+https://github.com/Utpal-Mishra/Swasthya)"
NS = {"atom": "http://www.w3.org/2005/Atom", "cap": "urn:oasis:names:tc:emergency:cap:1.2"}
SEVERITY = {"minor": "minor", "moderate": "moderate", "severe": "severe", "extreme": "extreme"}
NOTICE = (
    "Official Met Éireann warnings via MeteoAlarm. Each warning keeps its published warning area; "
    "a warning for your county is not proof that your exact location is affected."
)


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def to_utc(value: str | None) -> str | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def text(entry: ET.Element, path: str) -> str:
    node = entry.find(path, NS)
    return " ".join((node.text or "").split()) if node is not None else ""


def colour(event: str) -> str:
    first = event.split(" ", 1)[0].lower()
    return first if first in {"yellow", "orange", "red"} else "unknown"


def hazard(event: str) -> str:
    parts = event.split(" ", 1)
    return parts[1].strip() if len(parts) == 2 and colour(event) != "unknown" else (event or "Weather")


def parse_feed(xml: bytes | str, now: datetime | None = None) -> list[dict]:
    """Parse the MeteoAlarm Atom feed into de-duplicated, unexpired warnings."""
    now = now or datetime.now(timezone.utc)
    root = ET.fromstring(xml.encode("utf-8") if isinstance(xml, str) else xml)
    if root.tag != f"{{{NS['atom']}}}feed":
        raise ValueError("Not a MeteoAlarm Atom feed")
    warnings: dict[str, dict] = {}
    for entry in root.findall("atom:entry", NS):
        if text(entry, "cap:status").lower() not in {"actual", ""}:
            continue
        if text(entry, "cap:message_type").lower() == "cancel":
            continue
        event = text(entry, "cap:event")
        area = text(entry, "cap:areaDesc")
        expires = to_utc(text(entry, "cap:expires"))
        if expires and datetime.fromisoformat(expires.replace("Z", "+00:00")) <= now:
            continue
        identifier = text(entry, "cap:identifier") or text(entry, "atom:id")
        # The feed repeats one warning per geocode; area + identifier is unique.
        key = hashlib.sha256(f"{identifier}|{area}".encode("utf-8")).hexdigest()[:16]
        if key in warnings:
            continue
        cap_link = next(
            (l.get("href") for l in entry.findall("atom:link", NS) if l.get("type") == "application/cap+xml"),
            None,
        )
        warnings[key] = {
            "id": f"meteoalarm-ie-{key}",
            "source": "Met Éireann via MeteoAlarm",
            "source_kind": "official_weather_warning",
            "country_code": "IE",
            "title": text(entry, "atom:title") or f"{event} warning",
            "event": event,
            "hazard": hazard(event),
            "colour": colour(event),
            "severity": SEVERITY.get(text(entry, "cap:severity").lower(), "unknown"),
            "area": area,
            "areas": [a.strip() for a in area.replace(" and ", ",").split(",") if a.strip()],
            "issued_at": to_utc(text(entry, "cap:sent")) or to_utc(text(entry, "atom:updated")),
            "onset": to_utc(text(entry, "cap:onset")) or to_utc(text(entry, "cap:effective")),
            "expires": expires,
            "url": "https://www.met.ie/warnings",
            "cap_url": cap_link,
            "geographic_precision": f"Official warning area: {area}" if area else "Official warning area (see Met Éireann)",
        }
    order = {"red": 0, "orange": 1, "yellow": 2, "unknown": 3}
    return sorted(warnings.values(), key=lambda w: (order[w["colour"]], w.get("onset") or "", w["area"]))


def existing() -> dict:
    try:
        return json.loads(OUT.read_text(encoding="utf-8"))
    except Exception:
        return {"generated_at": None, "items": []}


def main() -> int:
    try:
        r = requests.get(FEED_URL, headers={"User-Agent": UA}, timeout=TIMEOUT)
        r.raise_for_status()
        items = parse_feed(r.content)
    except Exception as exc:
        print(f"::error title=Swasthya weather warnings::MeteoAlarm Ireland feed failed: {exc}")
        return 1

    old = existing()
    if old.get("items") == items:
        print(f"No material warning change; {len(items)} active warnings.")
        return 0
    payload = {
        "generated_at": now_iso(),
        "source": "Met Éireann warnings via MeteoAlarm / EUMETNET Atom feed",
        "source_url": FEED_URL,
        "licence": "MeteoAlarm terms, equivalent to CC BY 4.0",
        "notice": NOTICE,
        "items": items,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {len(items)} active Irish weather warnings")
    return 0


if __name__ == "__main__":
    sys.exit(main())
