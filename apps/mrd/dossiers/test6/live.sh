#!/bin/bash
# Every 5 minutes while the test runs: the progress block and the checklist in TEST-STEPS-2026-12-15.md, committed and pushed.
cd "$(dirname "$0")/.."
REPO=$(cd ../../.. && pwd); MD=../TEST-STEPS-2026-12-15.md
while true; do
  python3 test6/test6.py grade --md > /dev/null 2>&1
  {
    echo "<!-- progress -->"
    echo "## Progress at $(date '+%-I:%M%p')"
    echo
    echo "Plan usage: $(claude -p /usage 2>/dev/null | grep -E 'Current session' | sed 's/Current session: //')"
    echo
    echo '```'
    python3 test6/test6.py status 2>/dev/null
    echo '```'
    echo "Checks run so far: $(ls test6/results | wc -l | tr -d ' ') sessions, \$$(python3 -c "import json,glob;print(round(sum((json.load(open(f)).get('meta') or {}).get('cost_usd') or 0 for f in glob.glob('test6/results/*.json')),2))") at API prices."
    echo "<!-- /progress -->"
  } > test6/logs/progress.md
  python3 - <<'P'
import re
p='../TEST-STEPS-2026-12-15.md'; s=open(p).read(); b=open('test6/logs/progress.md').read()
s=re.sub(r'\n<!-- progress -->.*?<!-- /progress -->\n', '\n', s, flags=re.S)
i=s.index('## The six versions'); s=s[:i]+b+'\n'+s[i:]
open(p,'w').write(s)
P
  (cd "$REPO" && git add apps/mrd/TEST-STEPS-2026-12-15.md apps/mrd/dossiers/test6 apps/mrd/dossiers/ink/results-opus apps/mrd/dossiers/ink/results-packet && \
    git commit -q -m "MRD test: progress at $(date +%H:%M)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git pull -q --rebase && git push -q) > /dev/null 2>&1
  pgrep -f "test6/go.sh|ink-opus.mjs|test6.mjs" > /dev/null || exit 0
  sleep 300
done
