@echo off
rem Jednou povoli ve Windows firewallu pristup displeje k notebooku (port 8765). Zepta se na spravce.
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
netsh advfirewall firewall delete rule name="Montazni vyzva" >nul 2>&1
netsh advfirewall firewall add rule name="Montazni vyzva" dir=in action=allow protocol=TCP localport=8765 profile=any
echo.
echo Hotovo. Displej se ted muze pripojit k notebooku.
echo.
pause
