#!/bin/sh
# The whole Inkmini test, one job at a time (the Studio's model server answers one request at a time). Restartable.
cd "$(dirname "$0")/.."
python3 ink/ink.py code chile
python3 ink/ink.py code argentina
python3 ink/ink.py sources costa_rica
echo "ALL DONE $(date)"
