# MyLife · VESPER

React 19、TypeScript、Vite 和 Three.js。主线包括入口、总览、我的衣橱和我的收纳箱。历史 A/B 样张仅供设计对照。

| 使用方式 | 记录范围 | 启动或构建 |
| --- | --- | --- |
| 私人站点 | 受邀 ChatGPT 账号，支持跨设备同步 | [访问和发布说明](PRIVATE-DEPLOYMENT.md) |
| 单文件预览 | 当前浏览器的独立预览区，包含示例 | `npm run build:html` 生成 `.qa/MyLife.html` |
| 本机开发 | 标准 localStorage 与 IndexedDB，支持已有本机数据 | `npm run dev` 或 Windows 的 `start-preview.cmd` |

离线验收下载生成的 **MyLife.html** 后用现代浏览器打开，允许本机存储。所有字体、图片、MP4 和代码已内嵌。部分受管理的浏览器和手机文件预览器会禁止本地 HTML 执行或持久化。浏览器可能按文件路径隔离数据，移动或覆盖前先备份。

## 三维住宅样板

本机开发版与演示版可从收纳箱的「样板间」进入，也可直接使用 `#home`。住宅样板与同一浏览器来源的收纳箱共享库存，和正式私人站点账号相互独立。可用 `npm run build:html -- .qa/MyLife-Home-P0.html --home` 生成直接打开住宅的单文件版本。日常运行使用预先生成的 WebGL 模型与光照数据，无需安装 Blender。

- [操作和截图](CORE-PREVIEW.md#湖畔居三维住宅样板)
- [建模、烘焙与资源生成](../../tools/house/README.md)

## 开发

建议 Node.js 24，浏览器测试需要系统中已安装的 Chrome、Edge 或 Chromium。可通过 `BROWSER_PATH` 指定可执行文件。

```sh
npm ci
npm run dev
```

开发服务器默认仅监听这台电脑的 4173 端口。根目录、`/design-preview` 和 `/design-preview/core` 默认打开 VESPER。历史样张可通过 `/design-preview?direction=a` 和 `/design-preview?direction=b` 访问。

## 构建与验证

```sh
npm run verify
```

命令会完成类型检查、本机构建、私有站点构建、单文件打包、模型及 Worker 测试、浏览器回归。它自行启动并关闭临时预览服务，使用临时测试身份和本地数据库。`npm run verify -- /path/to/MyLife.html` 可指定交付位置。

- [操作和验收截图](CORE-PREVIEW.md)
- [验证记录及单独复测方式](QA.md)
- [素材与字体来源](ASSETS.md)
- [产品与架构](../../MyLife_Project_Starter/README.md)
