@echo off
title VIP Chess Mabar Queue Server
cd /d "%~dp0"
echo Menyalakan VIP Chess Mabar Queue...
start "" "http://localhost:3456/dashboard"
node src/server.js
pause
