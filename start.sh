#!/usr/bin/env sh
# Run BiteAhead on macOS/Linux: ./start.sh  (backend :8343, website :6001)
cd "$(dirname "$0")"
[ -f .env ] || { cp .env.example .env; echo "Fill in .env, then run again."; exit 1; }
python3 -m pip install -q -r backend/requirements.txt
[ -d web/node_modules ] || (cd web && npm install --no-audit --no-fund)
(cd backend && python3 -m uvicorn app:app --port 8343) &
(sleep 6; open http://localhost:6001 2>/dev/null || xdg-open http://localhost:6001) &
cd web && export NEXT_PUBLIC_API_URL=http://localhost:8343 && node node_modules/next/dist/bin/next build && node node_modules/next/dist/bin/next start --port 6001
