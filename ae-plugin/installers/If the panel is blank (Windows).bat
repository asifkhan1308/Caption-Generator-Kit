@echo off
rem Some Adobe app versions reject panels that are not from Adobe Exchange
rem and show them blank. This turns on the setting that lets them load.
for %%v in (9 10 11 12 13) do reg add "HKCU\Software\Adobe\CSXS.%%v" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul
echo Done. Restart After Effects or Premiere Pro.
pause
