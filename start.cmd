@echo off
rem Whiteboard with LLM - start the board server and open the board page.
cd /d %~dp0
start "Whiteboard with LLM (server)" /min node serve.js
timeout /t 1 /nobreak >nul
start "" http://localhost:8787/
echo Board: http://localhost:8787/
echo To stop the board, close the minimized server window.
