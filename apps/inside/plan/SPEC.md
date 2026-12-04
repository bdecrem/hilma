You are building one small part of "Inside Inkmini": tools that read what happens inside a language model
while it works, and push on it. Each job is one small Python script. Rules:

- Work only in this folder. Scripts go in src/. Run Python with `py`, never python3: `py` has numpy and mlx
  and the two helper modules below. No other packages; no pip.
- `from inkmini import Inkmini`: the model, opened up. Read how first: py -c "import inkmini; print(inkmini.__doc__)"
- `from llm import ask, ask_json`: ask the model a question. Read how first: py -c "import llm; print(llm.__doc__)"
- All data lives under the folder in the environment variable INSIDE_DATA (os.environ["INSIDE_DATA"]). Write
  nowhere else. The lead's fixed inputs (read only) are under os.environ["INSIDE_PLAN"].
- A script can be killed at any moment and started again. So it skips work whose output is already on disk,
  and writes every output file whole: write name.tmp, then os.replace(name.tmp, name). For a .jsonl file that
  grows, append one full line at a time and flush.
- Every script takes --limit N (do at most N units of work, then stop cleanly) and prints one short progress
  line per unit of work.
- Write the script in one go, then run the check. Do not explore the machine. Keep it under 120 lines.
