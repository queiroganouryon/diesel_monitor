@echo off
chcp 65001 >nul
setlocal
set NODE_USE_SYSTEM_CA=1
title Monitor Diesel Brasil (ANP + IBGE)
cd /d "%~dp0"

echo ==================================================
echo   Monitor Diesel Brasil - Inicializando...
echo ==================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERRO] Node.js nao encontrado no PATH.
  echo Instale o Node.js 22+ e tente novamente.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [1/2] Instalando dependencias...
  call npm install
  if errorlevel 1 (
    echo [ERRO] Falha ao instalar dependencias.
    pause
    exit /b 1
  )
)

powershell -NoProfile -Command "try { $a = Invoke-WebRequest -Uri 'http://127.0.0.1:3001/api/health' -TimeoutSec 2 -UseBasicParsing; $w = Invoke-WebRequest -Uri 'http://localhost:5173' -TimeoutSec 2 -UseBasicParsing; if ($a.StatusCode -eq 200 -and $w.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel%==0 (
  echo [INFO] A plataforma ja esta em execucao! Abrindo no navegador...
  start "" "http://localhost:5173"
  timeout /t 3 >nul
  exit /b 0
)

echo [INFO] Iniciando API (porta 3001) e Interface Web (porta 5173)...
echo [INFO] O navegador sera aberto automaticamente quando ficar pronto.
echo [INFO] Para encerrar, feche esta janela ou pressione Ctrl+C.
echo.

start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i = 0; $i -lt 60; $i++) { try { $r = Invoke-WebRequest -Uri 'http://localhost:5173' -TimeoutSec 2 -UseBasicParsing; if ($r.StatusCode -eq 200) { Start-Process 'http://localhost:5173'; exit 0 } } catch {} Start-Sleep -Milliseconds 500 }"

call npm run dev
if errorlevel 1 (
  echo.
  echo [AVISO] O servidor foi encerrado com erro.
  pause
)
endlocal
