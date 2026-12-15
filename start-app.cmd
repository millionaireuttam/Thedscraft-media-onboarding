@echo off
rem Starts Theascraft Media Tracking at http://localhost:3000 (restarts it if it crashes)
cd /d "%~dp0"
netstat -ano | findstr /r /c:":3000 .*LISTENING" >nul && (echo Already running at http://localhost:3000 & exit /b 0)
set TMP=D:\.tmp-build\tmp
set TEMP=D:\.tmp-build\tmp
set NEXT_TELEMETRY_DISABLED=1
if not exist logs mkdir logs
if exist logs\stop del logs\stop
:run
echo [%date% %time%] starting >> logs\server.log
node node_modules\next\dist\bin\next start -p 3000 >> logs\server.log 2>&1
if exist logs\stop (del logs\stop & echo [%date% %time%] stopped by stop-app >> logs\server.log & exit /b 0)
echo [%date% %time%] stopped, restarting in 10s >> logs\server.log
timeout /t 10 /nobreak >nul
goto run
