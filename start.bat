@echo off
chcp 65001 >nul
title LLM 能量站
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [!] 找不到 Node.js，請先安裝：https://nodejs.org  （選 LTS 版）
  echo.
  start https://nodejs.org
  pause
  exit /b
)

if not exist node_modules (
  echo  第一次執行，正在下載需要的元件，請稍等 1~3 分鐘...
  call npm install
  if errorlevel 1 (
    echo  [!] 安裝失敗，請檢查網路後再試一次
    pause
    exit /b
  )
)

echo  正在啟動 LLM 能量站...（這個黑色視窗可以最小化，關掉它小工具也會關閉）
call npm start
