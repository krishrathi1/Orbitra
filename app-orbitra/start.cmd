@echo off
cd /d "%~dp0"
echo Orbitra UI: http://localhost:5180/onboarding/welcome
start "" http://localhost:5180/onboarding/welcome
npx -y serve -s . -l 5180
