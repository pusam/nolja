@echo off
rem Nolja launcher: opens this folder at http://localhost:8765 so Chrome/Edge allow Joy-Con (WebHID).
rem The server itself is tools\serve.ps1. (It used to be one long command in this file, and Windows blocked that with "Access is denied".)
rem Keep this window open while playing. Close it to stop.
pushd "%~dp0" || (echo Cannot open this folder. & pause & exit /b 1)
if not exist "index.html" (echo index.html is missing here. Extract the whole zip first, then run start-game.bat. & pause & exit /b 1)
if not exist "tools\serve.ps1" (echo tools\serve.ps1 is missing here. Extract the whole zip first, then run start-game.bat. & pause & exit /b 1)
powershell -NoProfile -ExecutionPolicy Bypass -File "tools\serve.ps1" %*
if errorlevel 1 (echo Nolja could not start. The message above says why. & pause & exit /b 1)
