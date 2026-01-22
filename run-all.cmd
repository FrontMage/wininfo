@echo off
setlocal

set "ROOT=%~dp0"
set "LOG_DIR=%ROOT%logs"
if not exist "%LOG_DIR%" mkdir "%LOG_DIR%"

for /f %%i in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd_HHmmss"') do set "TS=%%i"
set "LOG_FILE=%LOG_DIR%\run_all_%TS%.log"

(
  echo [run] start %date% %time%
  echo [run] root %ROOT%
  echo [run] args --hfEndpoint https://hf-mirror.com --hfDurationMs 30000 --hfConcurrency 8 --hfMinFileSizeBytes 1048576 --logSteps
  echo [run] node path:
  where node
) > "%LOG_FILE%" 2>&1

echo [run] logging to %LOG_FILE%
set HF_LOG=1
powershell -NoProfile -Command "$env:HF_LOG='1'; & node '%ROOT%src\\cli.js' --hfEndpoint https://hf-mirror.com --hfDurationMs 30000 --hfConcurrency 8 --hfMinFileSizeBytes 1048576 --logSteps 2>&1 | Tee-Object -FilePath '%LOG_FILE%' -Append; exit $LASTEXITCODE"
set "EXITCODE=%ERRORLEVEL%"

echo [run] exit %EXITCODE% >> "%LOG_FILE%" 2>&1

echo Log saved to: %LOG_FILE%
exit /b %EXITCODE%
