#!/bin/zsh
# The proofs that the sheet task is solvable and its judge bites, on the machine that has Playwright
# (the Studio): the reference three times, an empty folder, two earlier model apps as they are and with
# the hooks added (hooks.js, to try the judge on a stranger's code), and three broken references
# (break.mjs). Model pages are only ever opened by score.mjs, over file://.
#   zsh hidden/proof/proofs.sh
export PATH=/opt/homebrew/bin:$PATH
P=${0:A:h}; T=${P:h:h}
cd $T
W=$(mktemp -d -t sheet-proof); out=$W/out; mkdir -p $out $W/empty
node $P/break.mjs hidden/reference/index.html $W/broken >/dev/null
hooked() {  # name folder-with-one-html: a copy of the page with hooks.js added before </body>
  local src=$(ls "$2"/*.html 2>/dev/null | head -1); [ -n "$src" ] || return
  mkdir -p $W/$1; cp $P/hooks.js $W/$1/
  perl -pe 's#</body>#<script src="hooks.js"></script></body>#i' "$src" > $W/$1/${src:t}
}
Q=$(ls -d ~/ola-trials/big/studio-qwen4-35b-a3b/spreadsheet-*/work 2>/dev/null | head -1)
I=$(ls -d ~/ola-trials/big/studio-inkling-2-mini/spreadsheet-*/work 2>/dev/null | head -1)
hooked qwen-hooked "$Q"; hooked inkling-hooked "$I"
run() {  # name folder
  [ -d "$2" ] || { echo "$1: no folder"; return }
  local s=$(date +%s)
  node score.mjs "$2" 2>$out/$1.err >$out/$1.json
  local code=$?
  local score=$(node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(r.pass+"/"+r.total)' $out/$1.json 2>/dev/null || echo "no json")
  echo "$1: $score exit=$code $(( $(date +%s)-s )) s"
  [ -n "$3" ] && grep '^FAIL' $out/$1.err | cut -c1-220 | sed 's/^/    /'
}
run ref-1 hidden/reference show
run ref-2 hidden/reference show
run ref-3 hidden/reference show
run empty $W/empty
run qwen-raw "$Q"
run inkling-raw "$I"
run qwen-hooked $W/qwen-hooked
run inkling-hooked $W/inkling-hooked
run break-paste-no-shift $W/broken/paste-no-shift show
run break-recalc-one-level $W/broken/recalc-one-level show
run break-loop-hangs $W/broken/loop-hangs show
cmp -s $out/ref-1.json $out/ref-2.json && cmp -s $out/ref-1.json $out/ref-3.json && echo "reference: the three JSON lines are identical" || echo "reference: the JSON lines differ"
echo "details: $out"
