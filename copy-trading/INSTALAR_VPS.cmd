@echo off
setlocal
cd /d "%~dp0"
title OLFX Copy - Instalacion VPS
echo OLFX COPY VPS - Instalacion del proceso permanente
echo Reutiliza tu vinculacion OLFX Connect. No pide rutas ni tokens.
echo.
py -3.12 install_vps.py
if errorlevel 1 (
 echo.
 echo La instalacion no se pudo confirmar. Conserva la vinculacion y las claves existentes.
 pause
 exit /b 1
)
echo.
pause
