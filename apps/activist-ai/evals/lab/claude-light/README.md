# Claude-light: one plan and one piece of advice from Claude, the local model builds

The prompts for the "light coordination by Claude Code" runs. Claude never sees the held-back checks and writes
no code. Run on the Mac with Claude Code, in a folder that holds only what is named:

- **Plan** (`plan-jobs.md`): the folder holds the task's `ask.md` and `files/`. Claude writes `plan.json`, which
  goes to the Studio and into `node lab.mjs run --task <id> --recipe duo:<any>,<builder> --plan-file plan.json
  --pause-after <N>`.
- **Advice** (`advise.md`): the folder holds the paused run's `summary.md` (and `plan.json`). Claude writes
  `advice.txt`, which goes into `node lab.mjs resume --run <folder> --advice-file advice.txt`.

Each call is `claude -p "$(cat <prompt>)" --model claude-opus-5-5 --output-format json --allowedTools
"Read,Write,Edit,Glob,Grep" --permission-mode acceptEdits`; the JSON it prints has the tokens used.
