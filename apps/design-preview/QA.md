# MyLife 验证记录

2026 年 12 月 14 日在 Debian 13、Node.js 24.22.3、Chromium 156.0.8078.79 上运行 `npm run verify`，类型检查、三种构建与 88 项检查全部通过。浏览器测试使用 Playwright Core 无头模式和独立上下文，3D 采用 SwiftShader 软件渲染。

## 结果

| 命令 | 通过 | 重点覆盖 |
| --- | ---: | --- |
| `npm run test:model` | 9/9 | 旧数据升级、嵌套移动、层数保护、碰撞、损坏输入与回收 |
| `npm run test:server` | 6/6 | 未登录和过期身份、同源校验、并发写入、恢复点、照片归属及清理 |
| `npm run test:account` | 4/4 | 入口焦点、键盘、名称、损坏档案、写入拒绝、减少动态效果及触控 |
| `npm run test:film` | 5/5 | 桌面及竖屏海报、播放、转屏、四幕取帧、减少动态效果、资源失败回退 |
| `npm run test:viewport` | 4/4 | 390px 布置和定位、横竖屏、WebGL 丢失及无 WebGL 时的画廊 |
| `npm run test:workflows` | 10/10 | 照片、盒中套盒、整盒迁移、到期筛选、批量操作、跨页冲突和备份 |
| `npm run test:cloud` | 10/10 | 两个身份、多个设备上下文、断网与版本冲突、相册隔离、衣橱和访问撤回 |
| `npm run test:storage` | 8/8 | 3D、画廊、跨房间查找、独立版迁移、标签页同步和触屏 |
| `npm run test:core` | 13/13 | VESPER、总览、衣橱、路由、主题与移动端导航 |
| `npm test` | 14/14 | 历史 A/B 样张、组件、布局和交互回归 |
| `npm run test:html -- .qa/MyLife.html --cloud` | 5/5 | 内嵌视频与图片、离线交互、无外部请求、备份往返与照片校验 |

本次单文件约 41.84 MiB，包含 20 个媒体文件及 12 份许可。测试确认 1440 × 900 视口的核心按钮为居中 224 × 224，唤醒前不加载视频，之后可播放内嵌的 24 秒 1600 × 900 MP4。独立入口套件另验收了竖屏 720 × 900 MP4。离线备份在本地 Worker 上导入后修改数量，再导出到另一离线浏览器上下文，核对嵌套位置、数量和照片的 SHA-256。

## 复测

从 `apps/design-preview` 运行以下命令。浏览器由 `tests/browser-path.mjs` 查找，可用 `BROWSER_PATH` 指定 Chrome、Chromium 或 Edge。

```sh
npm ci
npm run verify
```

默认生成 `.qa/MyLife.html`。可用 `npm run verify -- /path/to/MyLife.html` 指定交付路径。完整验证会自动启动并关闭临时预览服务。

- 单跑本机浏览器套件时先启动 `npm run dev`。如使用其他端口，用环境变量 `PREVIEW_URL` 指向服务根地址，末尾不加斜杠。
- 单跑 Worker 和云端浏览器套件前执行 `npm run build:cloud`。单独验收离线版先执行 `npm run build:html`，再执行 `npm run test:html`。加上文件路径和 `--cloud` 可覆盖账号往返，需先完成云端构建。
- 原始截图和报告生成在 `.qa/` 及子目录内。[验收图集和操作步骤](CORE-PREVIEW.md)链接到本次选取并目视检查的 16 张原始截图。账号截图使用测试身份，带示例库存的画面来自离线版或本机测试。

## 验证边界

- 云端套件使用实际构建的 Worker、Miniflare 的临时 D1 和 R2，以及测试专用的身份注入。已通过平台检查私有发布、版本对应关系和数据表。执行环境的网络策略限制了正式网址访问，未用真实生产账号登录。
- 受管理的 Chromium 限制 `file://` 导航。离线套件在断网上下文中直接提供交付文件的原始字节，阻止并记录其他请求。尚未覆盖各浏览器对本地文件持久化的差异。
- 390px 和横屏为触控模拟，未做实体手机、生产网络或经校准的 Web Vitals 测量。截图用于目视检查，不作为与参考图逐像素一致的证明。

[私人站点、数据边界和迁移](PRIVATE-DEPLOYMENT.md)
