@echo off
setlocal
cd /d "%~dp0"

echo [1/3] Checking MySQL 8.4 on port 3306...
netstat -ano | findstr ":3306 " | findstr "LISTENING" >nul
if errorlevel 1 (
  echo Starting local MySQL 8.4 Server...
  start "MySQL 8.4 Server" /min "C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqld.exe" --defaults-file="D:\CR_Tracking\mysql-config\my.ini"
  timeout /t 4 /nobreak >nul
) else (
  echo MySQL 8.4 is already running on port 3306.
)

echo [2/3] Starting ASP.NET Core Web API on http://127.0.0.1:5050 ...
start "CR Tracking API (5050)" cmd /k "cd /d %~dp0backend\CrTracking.Api && set ASPNETCORE_ENVIRONMENT=Development && dotnet run --urls http://127.0.0.1:5050"

timeout /t 3 /nobreak >nul

echo [3/3] Starting Angular Frontend on http://127.0.0.1:4200 ...
start "CR Tracking Frontend (4200)" cmd /k "cd /d %~dp0 && ng serve --port 4200 --host 127.0.0.1"

echo.
echo All services launched! Open http://127.0.0.1:4200 in your browser.
echo Sign in with username: sohaib.qamar
pause
