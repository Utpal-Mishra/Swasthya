#!/usr/bin/env bash
# Copy only the files the public site needs into an output folder.
set -euo pipefail
out="${1:-_site}"
rm -rf "$out"
mkdir -p "$out/data"
cp index.html styles.css page-layout.css public-health.css alerts.css connected.css mobile.css signals.js weather.js briefing.js app.js "$out/"
for f in public-health.json ie-wastewater.json weather-alerts.json source-status.json freshness-rules.json; do
  cp "data/$f" "$out/data/"
done
touch "$out/.nojekyll"
echo "Built $out:"; find "$out" -type f | sort
