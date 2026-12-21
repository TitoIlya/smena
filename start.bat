@echo off
chcp 65001 >nul
cd /d "%~dp0"

set "PORT=%~1"
if "%PORT%"=="" set "PORT=8765"

where python >nul 2>nul
if errorlevel 1 (
  echo Python не найден. Установите Python 3 с python.org или запустите любой статический сервер в этой папке.
  pause
  exit /b 1
)

echo Запускаю «Смену» на http://localhost:%PORT%
echo Не закрывайте это окно, пока пользуетесь приложением. Для остановки нажмите Ctrl+C.
start "" "http://localhost:%PORT%/index.html"
python -m http.server %PORT% --bind 127.0.0.1
pause
