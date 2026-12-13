@echo off
rem Starts Orar AAT with the bundled Node in this window; closing the window stops it.
rem Data lives in date\orar.db next to this file. PORT overrides 5173. package.mjs writes it with CRLF line ends.
chcp 65001 >nul
title Orar AAT
cd /d "%~dp0"
if not defined PORT set PORT=5173
set "DB=%~dp0date\orar.db"
set OPEN=1
echo Orarul rulează la http://localhost:%PORT%. Închideți această fereastră ca să-l opriți.
"%~dp0node\node.exe" "%~dp0app\server\index.mjs"
rem Keep the window open on a crash so the error can be read.
if errorlevel 1 pause
