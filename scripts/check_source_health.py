#!/usr/bin/env python3
"""Check that Swasthya's official sources are still answering and advancing.

Reads data/source-status.json (written by the fetchers) and the freshness
limits in data/freshness-rules.json, then:

- prints a GitHub Actions ::error:: for every source whose last fetch failed,
- prints a ::warning:: for every source whose newest data is older than its
  limit (the source answered, but has published nothing new),
- writes a Markdown report (for the job summary and the tracking issue),
- exits 1 when any source is failing or the status file itself is too old,
  so the scheduled workflow goes red and GitHub emails the owner.

Staleness alone is a warning, not a failure: when HPSC simply has not
published, there is nothing to fix in the code, and a permanently red job
would hide real breakages.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def parse(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def age_days(value: str | None, now: datetime) -> float | None:
    dt = parse(value)
    return None if dt is None else max(0.0, (now - dt).total_seconds() / 86400)


def evaluate(status: dict, rules: dict, now: datetime | None = None) -> list[dict]:
    """Return one finding per source: level is ok, stale or failing."""
    now = now or datetime.now(timezone.utc)
    findings: list[dict] = []
    generated = age_days(status.get("generated_at"), now)
    limit_hours = rules.get("status_max_age_hours", 18)
    if generated is None or generated * 24 > limit_hours:
        findings.append({
            "id": "pipeline", "label": "Scheduled refresh", "level": "failing",
            "detail": f"source-status.json was last written {status.get('generated_at') or 'never'}; the refresh job may not be running.",
        })
    source_rules = rules.get("sources", {})
    for source_id, entry in sorted(status.get("sources", {}).items()):
        label = entry.get("label", source_id)
        limit = source_rules.get(source_id, {}).get("warn_after_days", 30)
        age = age_days(entry.get("latest"), now)
        if not entry.get("ok"):
            level, detail = "failing", f"Last fetch failed: {entry.get('error') or 'unknown error'}"
        elif age is None:
            level, detail = "failing", "Fetch succeeded but no record carried a usable date."
        elif age > limit:
            level, detail = "stale", f"Newest data is {age:.0f} days old (limit {limit}). The source answered but has published nothing newer."
        else:
            level, detail = "ok", f"Newest data {age:.0f} days old."
        findings.append({"id": source_id, "label": label, "level": level, "detail": detail,
                         "latest": entry.get("latest"), "last_success_at": entry.get("last_success_at")})
    for source_id in source_rules:
        if source_id not in status.get("sources", {}):
            findings.append({"id": source_id, "label": source_id, "level": "failing", "detail": "No status recorded for this source."})
    return findings


def report(findings: list[dict]) -> str:
    icon = {"ok": "✅", "stale": "⚠️", "failing": "❌"}
    lines = ["| Source | State | Detail |", "|---|---|---|"]
    for f in findings:
        lines.append(f"| {f['label']} | {icon[f['level']]} {f['level']} | {f['detail']} |")
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--status", default=str(ROOT / "data" / "source-status.json"))
    ap.add_argument("--rules", default=str(ROOT / "data" / "freshness-rules.json"))
    ap.add_argument("--report", help="write the Markdown report here")
    args = ap.parse_args(argv)

    try:
        status = json.loads(Path(args.status).read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"::error title=Swasthya source health::Cannot read {args.status}: {exc}")
        return 1
    rules = json.loads(Path(args.rules).read_text(encoding="utf-8"))
    findings = evaluate(status, rules)
    for f in findings:
        if f["level"] == "failing":
            print(f"::error title=Swasthya {f['label']}::{f['detail']}")
        elif f["level"] == "stale":
            print(f"::warning title=Swasthya {f['label']}::{f['detail']}")
        else:
            print(f"ok: {f['label']}: {f['detail']}")
    text = report(findings)
    if args.report:
        Path(args.report).write_text(text, encoding="utf-8")
    print(text)
    return 1 if any(f["level"] == "failing" for f in findings) else 0


if __name__ == "__main__":
    sys.exit(main())
