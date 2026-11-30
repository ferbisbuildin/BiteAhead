#!/usr/bin/env sh
# Run BiteAhead on macOS/Linux: ./start.sh
cd "$(dirname "$0")"
[ -f .env ] || { cp .env.example .env; echo "Fill in .env, then run again."; exit 1; }
python3 -m pip install -q -r backend/requirements.txt
[ -f web/out/index.html ] || (cd web && npm install --no-audit --no-fund && npm run build)
(sleep 2; open http://localhost:8765 2>/dev/null || xdg-open http://localhost:8765) &
cd backend && python3 app.py
