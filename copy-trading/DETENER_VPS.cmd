@echo off
setlocal
echo Pausa primero tus grupos desde Copy Trade en el portal.
echo Esta accion solo detiene la tarea OLFX Copy VPS. No borra claves ni historiales.
schtasks /End /TN "OLFX Copy VPS"
schtasks /Change /TN "OLFX Copy VPS" /DISABLE
pause
