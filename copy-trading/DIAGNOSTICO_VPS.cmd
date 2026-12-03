@echo off
setlocal
title OLFX Copy - Diagnostico
"%LOCALAPPDATA%\OLFXCopyEngineManaged\venv\Scripts\python.exe" "%LOCALAPPDATA%\OLFXCopyEngineManaged\app\copy_vps.py" --diagnostic
echo.
echo Estado de la tarea de Windows:
schtasks /Query /TN "OLFX Copy VPS" /FO LIST
echo.
echo Los registros estan en %LOCALAPPDATA%\OLFXCopy\logs
pause
