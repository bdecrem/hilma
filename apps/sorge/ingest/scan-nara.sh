#!/bin/bash
# Reads NARA's open dataset (s3://nara-national-archives-catalog, public, no sign-in) for one collection and keeps the
# catalogue lines that belong to the given series. Used for the Bush Library's memcons and telcons:
#   bash ingest/scan-nara.sh GB-NSC 321498039,321498139 ~/sorge/cache/nara/hits.jsonl
# About 400 files of 1-3 MB for GB-NSC; one at a time with a short pause. Takes a while.
set -euo pipefail
COLL=$1; SERIES=$2; OUT=$3
UA="Mozilla/5.0 (compatible; research-library-fetcher/1.0)"
B=https://nara-national-archives-catalog.s3.amazonaws.com
PAT="\"naId\": *($(echo "$SERIES" | tr , '|'))[,}]"
mkdir -p "$(dirname "$OUT")"; : > "$OUT"
curl -s -A "$UA" "$B/?list-type=2&max-keys=1000&prefix=descriptions/collections/coll_$COLL/" \
  | grep -o "<Key>[^<]*</Key>" | sed "s/<[^>]*>//g" | while read -r k; do
  curl -s -A "$UA" "$B/$k" | grep -E "$PAT" >> "$OUT" || true
  sleep 0.3
done
echo "$(wc -l < "$OUT") lines in $OUT"
