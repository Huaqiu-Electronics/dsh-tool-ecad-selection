@echo off
setlocal
set "IMPECCABLE_SKILL_DIR=%~dp0.."
set "IMPECCABLE_SELF=%~f0"
call "%~dp0..\..\..\..\.agents\skills\impeccable\scripts\impeccable.cmd" %*
exit /b %errorlevel%
