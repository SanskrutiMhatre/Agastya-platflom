@echo off
rem Fallback: runs the server in this window, without the desktop application. Close the window (or press Ctrl+C) to stop it.
cd /d "%~dp0"
echo Starting Agastya Platform. When it says "Ready", open the address it shows in Microsoft Edge or Google Chrome.
echo.
AgastyaCtl.exe --console
echo.
echo The server has stopped. If this was not expected, run Collect-Report.bat.
pause
