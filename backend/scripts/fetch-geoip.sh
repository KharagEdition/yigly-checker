#!/bin/sh
# Downloads the DB-IP Lite databases (IP → location and IP → network) for the backend's IP look-ups
# (src/safety/geo.ts). Run by the Dockerfile at image build time; the files are never committed.
#
# DB-IP Lite: https://db-ip.com/db/lite.php, licensed CC BY 4.0. Attribution is in
# Web/landing/public/THIRD-PARTY-NOTICES.txt.
#
# Usage: fetch-geoip.sh <out-dir>
# Downloads dbip-city-lite (~127 MB), dbip-country-lite (~8 MB) and dbip-asn-lite (~10 MB). The
# backend chooses at run time which location database to load (GEOIP_LOCATION=city|country|off):
# City adds ~137 MB of memory, Country ~10 MB (measured 2026-11-27).
#
# DB-IP publishes one file per month; early in a month the new file may not exist yet, so the
# previous month is tried next. A failed download does not fail the build (GEOIP_REQUIRED=1 makes
# it fail): the backend then runs without location fields and logs that once.
set -eu

out="${1:?usage: fetch-geoip.sh <out-dir>}"
mkdir -p "$out"

year=$(date -u +%Y)
month=$(date -u +%m)
this_month="$year-$month"
prev_month=$(awk -v y="$year" -v m="$month" 'BEGIN { m = m - 1; if (m == 0) { m = 12; y = y - 1 } printf "%04d-%02d", y, m }')

# A valid .mmdb ends with its metadata, which starts with bytes AB CD EF + "MaxMind.com". busybox grep
# does not match inside binary data, so look at the printable strings of the file's tail.
is_mmdb() { tail -c 131072 "$1" 2>/dev/null | strings | grep -q "MaxMind.com"; }

fetch() { # fetch <db name> -> $out/<db name>.mmdb
  name="$1"
  for m in "$this_month" "$prev_month"; do
    url="https://download.db-ip.com/free/$name-$m.mmdb.gz"
    if curl -fsSL --proto '=https' --max-time 300 --retry 2 --max-filesize 200000000 -o "$out/$name.mmdb.gz" "$url" &&
      gunzip -f "$out/$name.mmdb.gz" && is_mmdb "$out/$name.mmdb"; then
      echo "fetch-geoip: $name $m ($(wc -c < "$out/$name.mmdb") bytes)"
      return 0
    fi
    rm -f "$out/$name.mmdb.gz" "$out/$name.mmdb"
  done
  return 1
}

failed=0
fetch "dbip-city-lite" || failed=1
fetch "dbip-country-lite" || failed=1
fetch "dbip-asn-lite" || failed=1

if [ "$failed" -ne 0 ]; then
  echo "fetch-geoip: WARNING could not download every DB-IP database; IP location fields will be empty" >&2
  if [ "${GEOIP_REQUIRED:-0}" = "1" ]; then exit 1; fi
fi
exit 0
