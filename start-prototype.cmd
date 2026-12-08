@echo off
setlocal
where node >nul 2>nul
if errorlevel 1 (
  if exist "C:\Program Files\Microsoft Visual Studio\18\Community\MSBuild\Microsoft\VisualStudio\NodeJs\node.exe" (
    set "PATH=C:\Program Files\Microsoft Visual Studio\18\Community\MSBuild\Microsoft\VisualStudio\NodeJs;%PATH%"
  )
)
cd /d "%~dp0"
echo Starting CR & Project Management System Prototype at http://localhost:4200 ...
npm start
