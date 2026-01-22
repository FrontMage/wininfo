@echo off
setlocal enabledelayedexpansion

set BASE=D:\CrowdComputed\cinebench\R15
set LOGDIR=D:\CrowdComputed\cinebench\logs

if not exist "%LOGDIR%" mkdir "%LOGDIR%"

set MODE=multi
if not "%~1"=="" set MODE=%~1

set EXE=%BASE%\cinebench.exe
if not exist "%EXE%" (
  for /f "delims=" %%F in ('dir /b /s "%BASE%\cinebench.exe" 2^>nul') do (
    set EXE=%%F
    goto :foundexe
  )
  for /f "delims=" %%F in ('dir /b /s "%BASE%\\CINEBENCH Windows 64 Bit.exe" 2^>nul') do (
    set EXE=%%F
    goto :foundexe
  )
  echo Cinebench exe not found under %BASE%.
  exit /b 1
)

:foundexe

if /I "%MODE%"=="multi" (
  set ARGS=-cb_cpux
) else if /I "%MODE%"=="single" (
  set ARGS=-cb_cpu1
) else if /I "%MODE%"=="all" (
  set ARGS=-cb_all
) else (
  echo Unknown mode: %MODE%
  echo Usage: run-cinebench-r15.cmd [multi|single|all]
  exit /b 1
)

for /f %%I in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd_HHmmss"') do set TS=%%I
set LOG=%LOGDIR%\cb_R15_%MODE%_%TS%.log

echo Running: "%EXE%" %ARGS%
"%EXE%" %ARGS% > "%LOG%" 2>&1

echo Log saved to: %LOG%
echo Scored lines (if any):
if exist "%LOG%" (
  findstr /B "CB" "%LOG%"
) else (
  echo Log file not found: %LOG%
)
exit /b 0
