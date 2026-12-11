@echo off
chcp 65001 >nul
title 打包 LLM 能量站
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo  [!] 找不到 Node.js，請先安裝：https://nodejs.org
  start https://nodejs.org
  pause
  exit /b
)

echo  正在安裝元件...
call npm install
if errorlevel 1 (
  echo  [!] 元件安裝失敗，請檢查網路後重試
  pause
  exit /b 1
)
echo  正在打包成 exe，需要幾分鐘...
call npm run dist
if errorlevel 1 (
  echo  [!] 打包失敗，請把上面的錯誤訊息截圖
  pause
  exit /b
)
echo.
echo  完成！安裝包在 dist 資料夾裡
start "" "%~dp0dist"
pause
