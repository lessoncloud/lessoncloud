@echo off
rem LessonCloud web search. Double-click to install (first time) and start.
rem   start.cmd test          try the running server
rem   start.cmd autostart     start by itself when you sign in to Windows
rem   start.cmd noautostart   undo that
setlocal
cd /d "%~dp0"
title LessonCloud web search
set "RUNKEY=HKCU\Software\Microsoft\Windows\CurrentVersion\Run"
set "PY=%~dp0runtime\python\python.exe"
set "PYTHONUTF8=1"
set "PYTHONHOME="
set "PYTHONPATH="
set "PYTHONNOUSERSITE=1"
chcp 65001 >nul

if /i "%~1"=="autostart" goto autostart
if /i "%~1"=="noautostart" goto noautostart

echo.
if exist "%PY%" goto ready
echo   Downloading Python into this folder (only the first time)...
set "PKG=%~dp0runtime\python.tar.gz"
if not exist runtime mkdir runtime
if exist runtime\unpack rmdir /s /q runtime\unpack
mkdir runtime\unpack
"%SystemRoot%\System32\curl.exe" -fsSL --retry 3 -o "%PKG%" "https://github.com/astral-sh/python-build-standalone/releases/download/20261215/cpython-3.13.18%%2B20261215-x86_64-pc-windows-msvc-install_only_stripped.tar.gz"
if errorlevel 1 goto nodownload
"%SystemRoot%\System32\certutil.exe" -hashfile "%PKG%" SHA256 | "%SystemRoot%\System32\findstr.exe" /i /c:"8eeb270d51cc9cd544cb6c314719f170b251859b61016ec7915494d016ef5932" >nul
if errorlevel 1 goto baddownload
"%SystemRoot%\System32\tar.exe" -xf "%PKG%" -C runtime\unpack
if errorlevel 1 goto baddownload
move runtime\unpack\python runtime\python >nul
if errorlevel 1 goto baddownload
rmdir runtime\unpack
del "%PKG%"

:ready
"%PY%" server.py %1
if errorlevel 1 goto failed
goto end

:autostart
reg add "%RUNKEY%" /v LessonCloudSearch /t REG_SZ /d "cmd /c start \"\" /min \"%~dp0start.cmd\"" /f >nul
if errorlevel 1 goto failed
echo   It will start by itself when you sign in to Windows.
goto end

:noautostart
reg delete "%RUNKEY%" /v LessonCloudSearch /f >nul 2>&1
echo   It will no longer start by itself.
goto end

:nodownload
echo   Python could not be downloaded. Check the internet connection and run start.cmd again.
goto failed

:baddownload
echo   The download was damaged. Run start.cmd again.

:failed
echo.
echo   It is not running. The reason is above, or in the data folder.
if not defined SEARCH_NO_PAUSE pause
exit /b 1

:end
endlocal
