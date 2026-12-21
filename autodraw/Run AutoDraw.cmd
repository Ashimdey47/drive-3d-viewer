@echo off
setlocal
cd /d "%~dp0"
set "PYTHONPATH=%CD%\local-libs"
set "XDG_CACHE_HOME=%CD%\local-libs\cache"
set "PY=python"
if exist "%CD%\.venv\Scripts\python.exe" set "PY=%CD%\.venv\Scripts\python.exe"
set "JOB=%~1"
if defined JOB goto ready
for /f "delims=" %%i in ('powershell.exe -NoProfile -STA -Command "Add-Type -AssemblyName System.Windows.Forms; $p=New-Object System.Windows.Forms.OpenFileDialog; $p.Title='Choose the job saved by Orbit AutoDraw'; $p.Filter='Orbit selection (*.json)|*.json'; if ($p.ShowDialog() -eq 'OK') { $p.FileName }"') do set "JOB=%%i"
:ready
if not defined JOB exit /b
"%PY%" "%CD%\autodraw.py" "%JOB%"
pause
