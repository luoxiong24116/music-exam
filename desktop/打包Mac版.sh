#!/bin/bash
# ============================================
# 音乐中考模拟试题 - Mac 一键打包脚本
# 生成 Mac 安装包 (.dmg)
# ============================================

echo "============================================"
echo " 音乐中考模拟试题 - Mac 打包脚本"
echo "============================================"
echo ""

cd "$(dirname "$0")"

# 设置国内镜像（解决 GitHub 下载慢的问题）
export ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
export ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"

echo "[1/3] 安装依赖..."
npm install || { echo "[错误] 依赖安装失败"; exit 1; }

echo "[2/3] 开始打包 Mac 安装包..."
npx electron-builder --mac dmg || { echo "[错误] 打包失败"; exit 1; }

echo "[3/3] 打包完成！"
echo ""
echo "产物位置：release/ 目录"
echo "  - 音乐中考模拟试题-1.0.0-arm64.dmg （Mac 安装包）"
echo ""
