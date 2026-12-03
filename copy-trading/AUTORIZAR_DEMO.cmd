@echo off
setlocal
title OLFX Copy - Autorizar cuenta demo
echo Pausa el grupo en el portal antes de autorizar una cuenta DEMO.
"%LOCALAPPDATA%\OLFXCopyEngineManaged\venv\Scripts\python.exe" "%LOCALAPPDATA%\OLFXCopyEngineManaged\app\managed_accounts.py" authorize-demo
echo.
pause
