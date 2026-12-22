@echo off
rem Caption Studio Pro: installs the panel for After Effects and Premiere Pro.
rem Double-click this file.
setlocal
set "DEST=%APPDATA%\Adobe\CEP\extensions\caption-studio-pro"
echo Installing Caption Studio Pro to:
echo   %DEST%
if exist "%DEST%" rmdir /s /q "%DEST%"
xcopy "%~dp0caption-studio-pro" "%DEST%\" /e /i /q /y >nul
if exist "%~dp0caption-studio-pro\META-INF\signatures.xml" (
  echo This copy is signed, so no other setup is needed.
) else (
  rem Unsigned build: let Adobe apps load panels that are not signed.
  for %%v in (9 10 11 12 13) do reg add "HKCU\Software\Adobe\CSXS.%%v" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul
)
echo.
echo Done. Restart After Effects or Premiere Pro, then open
echo Window ^> Extensions ^> Caption Studio Pro.
pause
