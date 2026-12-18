#!/usr/bin/env python3
"""Build the static public-health cache used by Swasthya.

The job intentionally favours authoritative feeds and conservative geography.
It never converts a country, county or wastewater-catchment publication into a
street-level patient claim.
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin

import feed_shim
import source_status
import pycountry
import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "public-health.json"
UA = "Swasthya-public-health-cache/1.2 (+https://github.com/Utpal-Mishra/Swasthya)"
SESSION = requests.Session()
SESSION.headers.update({"User-Agent": UA, "Accept": "application/json,text/html,application/rss+xml,application/xml;q=0.9,*/*;q=0.8"})
TIMEOUT = 30
NOTICE = "Country, regional and available local public-health signals are aggregated from official sources. Absence of a matched item does not mean absence of disease. Geographic precision is always shown."
HPSC_EPI_URL = "https://www.hpsc.ie/epidemiology-reports"

ALIASES = {
    "democratic republic of the congo": "CD",
    "dr congo": "CD",
    "drc": "CD",
    "republic of the congo": "CG",
    "united states of america": "US",
    "united states": "US",
    "usa": "US",
    "united kingdom": "GB",
    "uk": "GB",
    "south korea": "KR",
    "north korea": "KP",
    "russia": "RU",
    "iran": "IR",
    "syria": "SY",
    "laos": "LA",
    "vietnam": "VN",
    "bolivia": "BO",
    "venezuela": "VE",
    "tanzania": "TZ",
    "moldova": "MD",
}

COUNTRY_TERMS: list[tuple[str, str]] = []
for country in pycountry.countries:
    code = country.alpha_2
    names = {country.name}
    for attr in ("official_name", "common_name"):
        value = getattr(country, attr, None)
        if value:
            names.add(value)
    for name in names:
        COUNTRY_TERMS.append((name.lower(), code))
for name, code in ALIASES.items():
    COUNTRY_TERMS.append((name, code))
COUNTRY_TERMS.sort(key=lambda x: len(x[0]), reverse=True)


def iso_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def strip_html(value: object) -> str:
    if value is None:
        return ""
    return " ".join(BeautifulSoup(str(value), "html.parser").get_text(" ", strip=True).split())


def parse_date(value: object) -> str | None:
    """Parse a source date. Returns None rather than inventing "now" when the
    date is missing or unreadable, so undated items can never look fresh."""
    if not value:
        return None
    text = str(value).strip()
    text = re.sub(r"(\d{1,2})(st|nd|rd|th)\b", r"\1", text, flags=re.I)
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    except ValueError:
        pass
    formats = (
        "%a, %d %b %Y %H:%M:%S %z",
        "%d %B %Y",
        "%d %b %Y",
        "%d %B, %Y",
        "%d %b, %Y",
        "%d %m %Y",
        "%d/%m/%Y",
        "%Y-%m-%d",
    )
    for fmt in formats:
        try:
            dt = datetime.strptime(text, fmt)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
        except ValueError:
            continue
    return None


def age_days(value: str | None) -> float:
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return max(0.0, (datetime.now(timezone.utc) - dt.astimezone(timezone.utc)).total_seconds() / 86400)
    except Exception:
        return 10_000.0


def extract_countries(text: str) -> list[str]:
    hay = f" {text.lower()} "
    found: set[str] = set()
    for term, code in COUNTRY_TERMS:
        if re.search(rf"(?<![a-z]){re.escape(term)}(?![a-z])", hay):
            found.add(code)
    return sorted(found)


def get_json(url: str):
    r = SESSION.get(url, timeout=TIMEOUT)
    r.raise_for_status()
    return r.json()


WHO_DON_API = "https://www.who.int/api/hubs/diseaseoutbreaknews"
WHO_DON_PAGE = "https://www.who.int/emergencies/disease-outbreak-news"


def who_items_from_payload(payload: object) -> list[dict]:
    """Turn a WHO Disease Outbreak News API payload into cache items.

    The older /api/news/dons endpoint now answers 200 with an empty list, which
    the previous loader treated as success. That is how WHO ingestion went
    silently missing from September 2026. An empty payload is now an error.
    """
    records = payload.get("value") if isinstance(payload, dict) else payload
    if not isinstance(records, list) or not records:
        raise ValueError("WHO Disease Outbreak News API returned no records")
    out: list[dict] = []
    for row in records:
        title = strip_html(row.get("OverrideTitle") or row.get("Title") or row.get("title"))
        if not title:
            continue
        summary = strip_html(row.get("Summary") or row.get("Overview") or row.get("Description"))
        url_name = str(row.get("UrlName") or row.get("DonId") or "").strip()
        url = f"{WHO_DON_PAGE}/item/{url_name}" if url_name else WHO_DON_PAGE
        if not url_name:
            url_name = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
        countries = extract_countries(title)
        out.append({
            "id": f"who-{url_name}",
            "source": "WHO",
            "source_kind": "global_outbreak",
            "title": title,
            "published_at": parse_date(row.get("PublicationDateAndTime") or row.get("PublicationDate") or row.get("DateCreated")),
            "url": url,
            "countries": countries,
            "regions": [],
            "geographic_precision": "country/region as described in the WHO report" if countries else "global or multi-location event",
            "importance": "high" if countries else "moderate",
            "summary": summary[:700] or "WHO Disease Outbreak News item. Open the official report for current situation and guidance.",
        })
    if not out:
        raise ValueError("WHO Disease Outbreak News API records had no titles")
    return out


def who_items() -> list[dict]:
    params = {"$orderby": "PublicationDateAndTime desc", "$top": "40"}
    r = SESSION.get(WHO_DON_API, params=params, timeout=TIMEOUT)
    r.raise_for_status()
    return who_items_from_payload(r.json())


def ecdc_items() -> list[dict]:
    feeds = [
        ("https://www.ecdc.europa.eu/en/taxonomy/term/1505/feed", "regional_surveillance"),
        ("https://www.ecdc.europa.eu/en/taxonomy/term/1310/feed", "epidemiological_update"),
    ]
    out: list[dict] = []
    for url, kind in feeds:
        try:
            r = SESSION.get(url, timeout=TIMEOUT)
            r.raise_for_status()
            feed = feed_shim.loads(r.content)
        except Exception as exc:
            print(f"ECDC feed failed: {url}: {exc}")
            continue
        for entry in feed.entries[:30]:
            title = strip_html(entry.get("title"))
            summary = strip_html(entry.get("summary") or entry.get("description"))
            countries = extract_countries(f"{title} {summary}")
            out.append({
                "id": f"ecdc-{entry.get('id') or entry.get('link') or title}",
                "source": "ECDC",
                "source_kind": kind,
                "title": title,
                "published_at": parse_date(entry.get("published") or entry.get("updated")),
                "url": entry.get("link") or "https://www.ecdc.europa.eu/en/rss-feeds",
                "countries": countries,
                "regions": ["EU_EEA"],
                "geographic_precision": "EU/EEA regional surveillance; country names are extracted only when explicitly present",
                "importance": "moderate" if countries else "info",
                "summary": summary[:700] or "ECDC communicable-disease surveillance update.",
            })
    return out


def hpsc_items() -> list[dict]:
    url = HPSC_EPI_URL
    try:
        r = SESSION.get(url, timeout=TIMEOUT)
        r.raise_for_status()
    except Exception as exc:
        print(f"HPSC page failed: {exc}")
        return []
    soup = BeautifulSoup(r.text, "html.parser")
    out: list[dict] = []
    for row in soup.select("tr")[:60]:
        cells = row.find_all(["td", "th"])
        if len(cells) < 2:
            continue
        title = strip_html(cells[0].get_text(" ", strip=True))
        date_text = strip_html(cells[1].get_text(" ", strip=True))
        if not title or title.lower() in {"title", "report name"}:
            continue
        link = row.find("a", href=True)
        item_url = urljoin(url, link["href"]) if link else url
        out.append({
            "id": "hpsc-" + re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:120],
            "source": "HPSC",
            "source_kind": "national_surveillance",
            "title": title,
            "published_at": parse_date(date_text),
            "url": item_url,
            "countries": ["IE"],
            "regions": [],
            "geographic_precision": "Ireland national/report-specific surveillance",
            "importance": "info",
            "summary": "Official HPSC surveillance publication. Open the source for disease-specific geography, methods and interpretation.",
        })
    return out[:30]


def keep_fresh(item: dict) -> bool:
    kind = item.get("source_kind")
    if kind == "national_surveillance":
        max_days = 60
    else:
        max_days = 45
    return age_days(item.get("published_at", "")) <= max_days


def dedupe(items: list[dict]) -> list[dict]:
    seen: set[tuple[str, str]] = set()
    unique: list[dict] = []
    for item in items:
        if not keep_fresh(item):
            continue
        key = (item.get("source", ""), item.get("id") or item.get("url", "") or item.get("title", ""))
        if key in seen:
            continue
        seen.add(key)
        unique.append(item)
    unique.sort(key=lambda x: x.get("published_at", ""), reverse=True)
    return unique[:220]


def existing_payload() -> dict:
    try:
        return json.loads(OUT.read_text(encoding="utf-8"))
    except Exception:
        return {"generated_at": None, "notice": NOTICE, "items": []}


def newest(items: list[dict], field: str = "published_at") -> str | None:
    values = [str(i.get(field)) for i in items if i.get(field)]
    return max(values) if values else None


LOADERS = (
    ("who", "WHO Disease Outbreak News", WHO_DON_PAGE, lambda: who_items()),
    ("ecdc", "ECDC surveillance feeds", "https://www.ecdc.europa.eu/en/rss-feeds", lambda: ecdc_items()),
    ("hpsc", "HPSC epidemiology reports", HPSC_EPI_URL, lambda: hpsc_items()),
)


def main() -> None:
    fetched: list[dict] = []
    failed: list[str] = []
    for source_id, label, url, loader in LOADERS:
        try:
            items = loader()
            error = None
        except Exception as exc:
            items, error = [], f"{type(exc).__name__}: {exc}"[:300]
        if not items:
            failed.append(source_id)
            print(f"::warning title=Swasthya {label}::{error or 'no records returned'}")
        source_status.record(source_id, label=label, ok=bool(items), count=len(items), latest=newest(items), url=url, error=error)
        fetched.extend(items)

    old = existing_payload()
    old_items = old.get("items", [])
    items = dedupe(fetched)
    # Keep the last good items only for sources that failed this run, so one
    # outage does not wipe the cache, but the failure is still recorded above.
    for source_id in failed:
        label = {"who": "WHO", "ecdc": "ECDC", "hpsc": "HPSC"}[source_id]
        items.extend(i for i in old_items if i.get("source") == label and keep_fresh(i))
    items = dedupe(items)

    if items == old_items:
        print(f"No material public-health change; keeping existing cache with {len(items)} items.")
        return

    payload = {"generated_at": iso_now(), "notice": NOTICE, "items": items}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {len(items)} public-health items to {OUT}")


if __name__ == "__main__":
    main()
