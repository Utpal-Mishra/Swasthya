"""Shared provider-health record for Swasthya's scheduled fetchers.

Every fetcher reports what it saw on each run to data/source-status.json:
whether the source answered, how many records it returned and the newest
publication or sample date among them. The site shows this next to each
signal, and scripts/check_source_health.py turns it into loud CI warnings.

A silent fallback to an old cache is the failure this file exists to prevent.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STATUS_PATH = ROOT / "data" / "source-status.json"


def iso_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def load(path: Path = STATUS_PATH) -> dict:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(payload, dict) and isinstance(payload.get("sources"), dict):
            return payload
    except Exception:
        pass
    return {"generated_at": None, "sources": {}}


def record(
    source_id: str,
    *,
    label: str,
    ok: bool,
    count: int,
    latest: str | None,
    url: str,
    error: str | None = None,
    note: str | None = None,
    path: Path = STATUS_PATH,
) -> dict:
    """Merge one source's result for this run into the shared status file.

    `latest` is the newest date the source itself published (not when we
    checked). When a run fails, the previous `latest` and `last_success_at`
    are kept so staleness keeps counting from real data.
    """
    payload = load(path)
    previous = payload["sources"].get(source_id, {})
    now = iso_now()
    entry = {
        "label": label,
        "url": url,
        "checked_at": now,
        "ok": bool(ok and count > 0),
        "count": count,
        "latest": latest if ok and latest else previous.get("latest"),
        "last_success_at": now if ok and count > 0 else previous.get("last_success_at"),
        "error": None if ok and count > 0 else (error or "Source returned no usable records"),
    }
    if note:
        entry["note"] = note
    payload["sources"][source_id] = entry
    payload["generated_at"] = now
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    state = "ok" if entry["ok"] else "FAILED"
    print(f"[source-status] {source_id}: {state}, {count} records, latest {entry['latest']}" + (f", error: {entry['error']}" if entry["error"] else ""))
    return entry
