// 音乐中考模拟试题 - Electron 桌面壳
// 加载站点根目录的 index.html，作为本地离线桌面应用运行
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');

// 站点资源根目录
// 开发模式（electron .）：__dirname = desktop/，站点在上一级
// 打包后：资源被映射到 app.asar 内的 site/ 子目录
const SITE_ROOT = fs.existsSync(path.join(__dirname, 'site', 'index.html'))
  ? path.join(__dirname, 'site')
  : path.join(__dirname, '..');

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 820,
    minHeight: 600,
    title: '音乐中考 · 在线练习与学情系统',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#F2F2F7',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      // 允许本地相对路径加载音频/图片
      webSecurity: true,
    },
  });

  // 加载入口页
  win.loadFile(path.join(SITE_ROOT, 'index.html'));

  // 外部链接用系统浏览器打开，避免在应用内跳走
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  // 隐藏默认菜单（可选保留开发者工具快捷键）
  Menu.setApplicationMenu(null);

  return win;
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
