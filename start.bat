@echo off
rem Double-click to run BiteAhead: installs deps once, starts the server, opens the app.
cd /d "%~dp0"
if not exist .env (
  copy .env.example .env >nul
  echo Created .env - fill in SCRAPINGDOG_API_KEY and GEMINI_API_KEY, then run start.bat again.
  notepad .env
  exit /b
)
python -m pip install -q -r backend\requirements.txt
start "" http://localhost:8765
cd backend
python app.py
pause
