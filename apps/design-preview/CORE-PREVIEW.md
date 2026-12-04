# 光启控制台

Windows 双击 `start-core-preview.cmd` 或 `start-preview.cmd`，即可打开[本机预览](http://127.0.0.1:4173/design-preview/core)。预览服务的根路径和 `/design-preview` 也默认进入点火页。A/B 的旧样张保留在浏览设置中。

## 三屏操作

| 屏幕 | 如何操作 |
| --- | --- |
| 光启核心 | 待机时外环缓转。将指针移到反应堆或“启动”上，光芯提亮，外侧导线展开。点击或按 Enter、空格点火后进入总览。启用减少动态效果时直接切换。 |
| 模块总览 | 两个同级模块：**我的衣橱**、**我的收纳箱**。衣橱卡片同时展示衣物、形象、穿搭三个分区；收纳箱卡片使用房间缩略图。 |
| 模块工作区 | 顶栏显示模块名，右侧「模块总览」返回。我的衣橱用分区栏切换「衣物 / 形象 / 穿搭」（`#wardrobe`、`#wardrobe/avatar`、`#wardrobe/outfit`），三个分区共享收藏与搭配状态，并可互相跳转（去搭配、用于穿搭、更换形象、选择衣物）。旧链接 `#avatar`、`#outfit` 会自动改写到衣橱分区。 |

页面一次挂载一个工作区。点击切屏会更新地址，浏览器前进、后退及刷新可以还原当前屏。底栏只在点火页和总览出现，进入模块后高度全部让给工作区。滚轮和触摸滑动不会带出下一屏，弹窗在较小视口中可单独查看。收藏与搭配仅保留在当前页面会话内。

## 视觉与功能范围

外壳和两个模块共用 [MyLife HUD 视觉系统 v2](../../MyLife_Project_Starter/docs/design/hud-visual-system.md)（实现：`src/system/hud.css`）：同一套颜色、字体、按钮、分段控件、玻璃面板、弹窗与线性图标。青色只表示交互，琥珀色只表示主操作；模块识别色（衣橱青、收纳箱琥珀）只用于卡片光晕、舞台聚光和刻度线。照片、全息图和像素房间作为内容画面保持原貌。

模块卡片在悬停或键盘聚焦时显示取景框（衣橱的两侧全息图同时展开）。触屏点一次即可进入模块。浏览设置可随时关闭动态效果。[素材记录](ASSETS.md)

该预览提供本机交互。账号、上传、AI 人像生成和 AI 试穿仍待开发。

## 我的收纳箱

从模块总览进入[我的收纳箱](http://127.0.0.1:4173/design-preview/core#storage)。初始房间叫「书房」，可直接摆放物件或搬动柜子。打开抽屉即可记入物品、照片和说明。搜索「蓝色挂绳」可打开窗边矮柜的中层抽屉并高亮示例钥匙。全屋总览与搜索使用同一份家庭记录，位置按房间、柜子、抽屉组织。

收纳记录保存于当前 ML 地址的浏览器 IndexedDB。旧独立版可在原来的浏览器和地址打开设置，选择「导出收纳记录」，再到 ML 的「房间设置 → 导入独立版记录」核对并导入。若旧页面缺少导出按钮，离线 HTML 用户可以在原路径更新为[带导出功能的离线版](../../tools/storage-migration/legacy-offline.html)，保留原文件名。使用旧站点源码的开发者可将[导出功能补丁](../../tools/storage-migration/standalone-export.patch)应用到独立版 V6 的 `d4eba3c`。

在 `apps/design-preview` 执行 `npm run test:storage`，会从 ML 首页验收布置、物品存取、全屋搜索、旧版迁移及手机布局。

验收图片来自本分支构建后的页面。桌面使用 1440 × 900 视口，手机使用浏览器模拟的 390 × 844 视口。[模块入口](docs/storage-review/modules.png) · [桌面房间](docs/storage-review/desktop.png) · [手机进入房间并定位抽屉](docs/storage-review/mobile-flow.png)

## 验证

先启动本机预览服务，再执行 `npm run build`、`npm run test:core`、`npm run test:storage` 和 `npm test`。测试会自动查找本机 Edge / Chrome（Windows、macOS、Linux），也可用 `BROWSER_PATH` 指定浏览器。Core 浏览器测试检查实际挂载页数、页面和内容区尺寸、滚轮、点火、焦点、浏览历史、模块操作、触屏模拟及图片异常。机器报告与桌面、平板、手机截图位于 `.qa/core/`。A/B 的报告位于 `.qa/browser-report.json`。
