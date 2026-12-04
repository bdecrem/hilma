#!/bin/bash
# How reliably is the M1 iMac (at Bart's home, Tailscale 100.94.183.69) reachable from this Mac?
#   scripts/m1-reach.sh run [hours]   one try a minute for N hours (default 24), appended to the log
#   scripts/m1-reach.sh report        the numbers so far
# One try = one ping and one real key sign-in over ssh that runs `true`. A sign-in that succeeds once a
# minute is ordinary use: sshd only penalises failed or unauthenticated connections, and the M1 has no
# firewall or rate limit (looked Dec 4, 2026). No web server on the M1 is touched.
# A ping to 1.1.1.1 tells "the M1 is away" apart from "this Mac is offline".
M1=100.94.183.69; DIR="$HOME/Desktop/m1-reach"; LOG="$DIR/log.csv"; mkdir -p "$DIR"
case "$1" in
run)
  hours=${2:-24}; end=$(( $(date +%s) + hours*3600 ))
  [[ -f $LOG ]] || echo "time,epoch,internet,ping_ms,ssh,ssh_s" > "$LOG"
  while (( $(date +%s) < end )); do
    t0=$(date +%s)
    net=$(ping -c1 -t3 1.1.1.1 >/dev/null 2>&1 && echo ok || echo down)
    pm=$(ping -c1 -t5 $M1 2>/dev/null | sed -n 's/.*time=\([0-9.]*\) ms/\1/p'); pm=${pm:-fail}
    s0=$(perl -MTime::HiRes=time -e 'printf "%.2f",time')
    if ssh -o BatchMode=yes -o ConnectTimeout=15 -o ControlMaster=no -o ControlPath=none bart@$M1 true 2>/dev/null
    then sr=ok; else sr=fail; fi
    ss=$(perl -MTime::HiRes=time -e "printf '%.2f',time-$s0")
    echo "$(date '+%Y-%m-%d %H:%M:%S'),$t0,$net,$pm,$sr,$ss" >> "$LOG"
    left=$(( 60 - ($(date +%s) - t0) )); (( left > 0 )) && sleep $left
  done ;;
report)
  awk -F, 'NR>1 {
      n++; if (prev && $2-prev > 150) { gaps++; gapmin += ($2-prev)/60 } prev=$2
      if ($3=="down") { off++; next }
      m++; if ($5=="ok") { ok++; sum+=$6; if ($6>max) max=$6; if (run) { outs++; if (run>longest) longest=run; run=0 } }
      else { bad++; run++; if (run==1) start[++k]=$1 }
      if ($4=="fail") pf++
    }
    END { if (run) { outs++; if (run>longest) longest=run }
      printf "tries %d over %.1f h\n", n, n/60
      printf "M1 answered ssh: %d of %d (%.2f%%)\n", ok, m, m?100*ok/m:0
      printf "outages: %d, longest %d min; pings lost: %d\n", outs, longest, pf
      printf "ssh sign-in time: average %.2f s, slowest %.2f s\n", ok?sum/ok:0, max
      printf "not counted: %d tries with this Mac offline, %d gaps where this Mac was not measuring (%.0f min)\n", off, gaps, gapmin
      for (i=1;i<=k;i++) print "  outage began " start[i] }' "$LOG" ;;
*) echo "usage: $0 run [hours] | report"; exit 1 ;;
esac
