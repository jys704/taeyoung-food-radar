@echo off
setlocal
cd /d "%~dp0.."
node tools\collect-notices.js %*
