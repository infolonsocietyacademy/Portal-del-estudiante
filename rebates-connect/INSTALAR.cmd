@echo off
powershell.exe -NoProfile -Command "Start-Process powershell.exe -Verb RunAs -ArgumentList '-NoExit -NoProfile -File ""%~dp0Install.ps1""'"
