#!/bin/bash
# Runs detached on the Mac (nohup ... & disown). At the deadline it deletes the cluster, whatever state the run is in,
# and keeps retrying until Together lists no clusters; then deletes the volume if one is given.
# Usage: watchdog.sh <cluster id> <deadline unix time> <env file> [volume id]
CID=$1; DL=$2; ENVF=$3; VOL=${4:-}
LOG=$(dirname "$0")/watchdog.log
while [ "$(date +%s)" -lt "$DL" ]; do
  [ -f "$(dirname "$0")/STOP_WATCHDOG" ] && { echo "$(date) stopped by hand" >> "$LOG"; exit 0; }
  sleep 20
done
echo "$(date) deadline reached, deleting $CID" >> "$LOG"
for i in $(seq 1 30); do
  ( set -a; . "$ENVF"; set +a; tg clusters delete "$CID" --force --non-interactive --json ) >> "$LOG" 2>&1
  n=$( ( set -a; . "$ENVF"; set +a; tg clusters list --json ) 2>/dev/null | python3 -c "import json,sys; print(len(json.load(sys.stdin).get('clusters') or []))" 2>/dev/null)
  echo "$(date) clusters left: $n" >> "$LOG"
  [ "$n" = "0" ] && break
  sleep 30
done
# the volume made with the cluster: find it by name when no id was given
[ -z "$VOL" ] && sleep 60 && VOL=$( ( set -a; . "$ENVF"; set +a; tg clusters storage list --json ) 2>/dev/null | python3 -c "import json,sys; print(' '.join(v['volume_id'] for v in json.load(sys.stdin).get('volumes') or [] if v.get('volume_name')=='inkling-art-vol'))")
[ -n "$VOL" ] && for V in $VOL; do for i in $(seq 1 20); do
  ( set -a; . "$ENVF"; set +a; tg clusters storage delete "$V" --force --non-interactive --json ) >> "$LOG" 2>&1 && break
  sleep 30
done; done
echo "$(date) watchdog done" >> "$LOG"
