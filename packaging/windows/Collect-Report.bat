@echo off
rem Writes everything needed to find out why Agastya Platform does not start into one text file. Changes nothing, sends nothing.
setlocal
cd /d "%~dp0"
set "OUT=%USERPROFILE%\Agastya-Report.txt"
echo Collecting, please wait...
> "%OUT%" echo Agastya Platform report  %DATE% %TIME%
>>"%OUT%" ver
>>"%OUT%" echo Program folder: %CD%
>>"%OUT%" echo.
>>"%OUT%" echo ---- .NET Framework
reg query "HKLM\SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full" /v Release >>"%OUT%" 2>&1
>>"%OUT%" echo.
>>"%OUT%" echo ---- self-check
AgastyaCtl.exe --doctor >>"%OUT%" 2>&1
>>"%OUT%" echo self-check exit code %ERRORLEVEL%
>>"%OUT%" echo.
>>"%OUT%" echo ---- logs
powershell -NoProfile -ExecutionPolicy Bypass -Command "$d=@('.\data\logs', (Join-Path $env:ProgramData 'Agastya Platform\logs'), (Join-Path $env:LOCALAPPDATA 'Agastya Platform\logs')); foreach($f in (Get-ChildItem -Path $d -Filter *.log -ErrorAction SilentlyContinue)) { '== ' + $f.FullName; Get-Content -LiteralPath $f.FullName -Tail 80 }" >>"%OUT%" 2>&1
>>"%OUT%" echo.
>>"%OUT%" echo ---- Windows crash messages
wevtutil qe Application /c:15 /rd:true /f:text /q:"*[System[Provider[@Name='.NET Runtime' or @Name='Application Error']]]" >>"%OUT%" 2>&1
echo.
echo The report is in "%OUT%"
start "" notepad "%OUT%"
pause
