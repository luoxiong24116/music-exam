@echo off
chcp 65001 >nul
REM ============================================
REM 音乐中考模拟试题 - Windows 一键打包脚本
REM 生成 Windows 安装包 (.exe) 和绿色版 (portable)
REM ============================================

echo ============================================
echo  音乐中考模拟试题 - Windows 打包脚本
echo ============================================
echo.

REM 检查 Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [错误] 未检测到 Node.js，请先安装：https://nodejs.org/
    pause
    exit /b 1
)

echo [1/4] 检查 Node.js 版本...
node --version

REM 切换到脚本所在目录
cd /d "%~dp0"

echo [2/4] 安装依赖（首次运行较慢，需下载 Electron）...
call npm install
if %errorlevel% neq 0 (
    echo [错误] 依赖安装失败。如果是网络问题，可设置国内镜像：
    echo   npm config set registry https://registry.npmmirror.com
    echo   npm config set electron_mirror https://npmmirror.com/mirrors/electron/
    pause
    exit /b 1
)

echo [3/4] 开始打包 Windows 安装包...
call npx electron-builder --win
if %errorlevel% neq 0 (
    echo [错误] 打包失败，请检查上方错误信息。
    pause
    exit /b 1
)

echo [4/4] 打包完成！
echo.
echo 产物位置：release\ 目录
echo   - 音乐中考模拟试题-Setup-1.0.0.exe    （安装版，双击安装）
echo   - 音乐中考模拟试题-1.0.0-portable.exe  （绿色版，免安装）
echo.
pause
