@echo off
chcp 65001 >nul
title 安装「我的酒馆」服务端插件
node "%~dp0服务端插件\安装.mjs" "%~dp0"
echo.
pause
