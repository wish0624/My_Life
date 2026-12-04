import { existsSync } from 'node:fs';

// 浏览器测试共用：优先读取 BROWSER_PATH / EDGE_PATH，否则按平台查找已安装的 Edge 或 Chrome。
const candidates = {
  win32: ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'],
  darwin: ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
  linux: ['/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'],
}[process.platform] || [];

export const executablePath = process.env.BROWSER_PATH || process.env.EDGE_PATH || candidates.find(path => existsSync(path));
if (!executablePath) throw new Error('未找到 Edge / Chrome，请用 BROWSER_PATH 指定浏览器可执行文件。');
