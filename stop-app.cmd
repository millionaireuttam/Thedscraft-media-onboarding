@echo off
rem Stops the local Theascraft Media Tracking server
cd /d "%~dp0"
if not exist logs mkdir logs
echo stop > logs\stop
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":3000 .*LISTENING"') do taskkill /pid %%p /f >nul
echo Stopped.
