@echo off
if exist "%LOCALAPPDATA%\RoadPulseWorker\pairing.dpapi" del "%LOCALAPPDATA%\RoadPulseWorker\pairing.dpapi"
echo Local pairing cleared. Generate a new worker key in the RoadPulse admin page and run Start-Worker.cmd.
pause
