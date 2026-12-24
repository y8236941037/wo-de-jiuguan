@echo off
chcp 65001 >nul
title 卸载「我的酒馆」服务端插件
node "%~dp0服务端插件\安装.mjs" --remove "%~dp0"
echo.
pause
