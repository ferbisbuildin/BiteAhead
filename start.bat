@echo off
rem Double-click to run BiteAhead: installs everything once, builds the web app, starts the server, opens it.
cd /d "%~dp0"
if not exist .env (
  copy .env.example .env >nul
  echo Created .env - fill in SCRAPINGDOG_API_KEY and GEMINI_API_KEY, then run start.bat again.
  notepad .env
  exit /b
)
python -m pip install -q -r backend\requirements.txt
if not exist web\out\index.html (
  echo Building the web app, first run only...
  pushd web
  call npm install --no-audit --no-fund
  call npm run build
  popd
)
start "" http://localhost:8765
cd backend
python app.py
pause
