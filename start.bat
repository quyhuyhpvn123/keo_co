@echo off
chcp 65001 >nul
title KEO CO CHIA PHE - TikTok LIVE
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Can cai Node.js 18 tro len tu https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  echo Dang cai dat goi lan dau ^(npm install^)...
  call npm install
  if errorlevel 1 (
    echo Cai dat that bai. Kiem tra mang roi chay lai.
    pause
    exit /b 1
  )
)
node -e "fetch('http://127.0.0.1:3100/api/state',{signal:AbortSignal.timeout(1500)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
if not errorlevel 1 (
  echo Game dang chay. Mo trang test...
  start "" "http://localhost:3100/?debug=true"
  exit /b 0
)
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://localhost:3100/?debug=true'"
node server.js %*
pause
