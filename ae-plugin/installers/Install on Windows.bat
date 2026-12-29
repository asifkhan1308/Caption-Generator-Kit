@echo off
rem Caption Studio Pro: installs the panel for After Effects and Premiere Pro.
rem Extract the whole zip, then double-click this file in the extracted folder.
setlocal
set "SRC=%~dp0caption-studio-pro"
set "DEST=%APPDATA%\Adobe\CEP\extensions\caption-studio-pro"
rem The version being replaced waits here until the new one is in place. It is
rem outside "extensions", so Adobe apps never see two panels.
set "OLD=%APPDATA%\Adobe\CEP\caption-studio-pro-old"

rem Started from inside the zip, Windows unpacks this file but not the plugin.
if not exist "%SRC%\CSXS\manifest.xml" goto notextracted

echo Installing Caption Studio Pro to:
echo   "%DEST%"
if exist "%OLD%" rmdir /s /q "%OLD%"
if exist "%OLD%" goto inuse
rem Windows can't move the folder while an Adobe app has one of its files open.
if exist "%DEST%" move "%DEST%" "%OLD%" >nul 2>&1
if exist "%DEST%" goto inuse
xcopy "%SRC%" "%DEST%\" /e /i /q /y >nul
if errorlevel 1 goto copyfailed
if exist "%OLD%" rmdir /s /q "%OLD%"

if exist "%SRC%\META-INF\signatures.xml" (
  echo This copy is signed, so no other setup is needed.
) else (
  rem Unsigned build: let Adobe apps load panels that are not signed.
  for %%v in (9 10 11 12 13) do reg add "HKCU\Software\Adobe\CSXS.%%v" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul
)
echo.
echo Done. Restart After Effects or Premiere Pro, then open
echo Window ^> Extensions ^> Caption Studio Pro.
pause
exit /b 0

:notextracted
echo NOT INSTALLED: the plugin files are not next to this installer.
echo.
echo Extract the whole zip first:
echo   1. Close this window.
echo   2. Right-click the zip you downloaded and choose "Extract All".
echo   3. In the folder that opens, double-click "Install on Windows.bat".
goto notinstalled

:inuse
echo.
echo NOT INSTALLED: the version you already have is in use.
echo Close After Effects and Premiere Pro, then run this installer again.
goto notinstalled

:copyfailed
if exist "%DEST%" rmdir /s /q "%DEST%"
if not exist "%DEST%" if exist "%OLD%" move "%OLD%" "%DEST%" >nul
echo.
echo NOT INSTALLED: the files could not be copied. The disk may be full.
echo Free some space, then run this installer again.

:notinstalled
echo.
if exist "%DEST%\CSXS\manifest.xml" echo The version you already had is still installed.
pause
exit /b 1
