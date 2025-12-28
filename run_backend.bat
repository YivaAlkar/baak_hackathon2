@echo off
echo Backend baslatiliyor...
cd /d "c:\Users\muham\sondeneme\PythonProject6"
call .venv\Scripts\activate.bat
cd baak-backend
echo Sunucu 8000 portunda baslatiliyor...
uvicorn server.main:app --reload --port 8000
pause
