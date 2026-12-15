# 前端架构

实现位于 `apps/design-preview/`，基于 React 19、Vite 7 与 TypeScript。`src/runtime.ts` 管理离线素材与浏览器存储命名，`src/cloud.ts` 提供站点 API。

## 1. 技术栈

| 类别 | 选择 | 说明 |
| --- | --- | --- |
| 框架 | React 19、TypeScript 5.9、Vite 7 | `npm run typecheck` / `build` 为准入门槛 |
| 3D | Three.js | 独立 `three` 文件，只有进入 3D 房间才加载。入口核心使用内联 SVG，景观为本地海报与 MP4，星轨由 WorldBackdrop 绘制。 |
| 动效 | CSS 过渡 + canvas | 主路由不加载 `motion`；`motion` 只被懒加载的归档 A/B 探索稿 `App` 使用。模式与预算见 [Motion System](../design/motion-system.md) |
| 字体 | `@fontsource-variable/geist`、`inter` | WOFF2 自托管 |
| 存储 | 本机使用 IndexedDB 和 localStorage，私人站点使用 Worker、D1 与 R2 | 详见[数据模型](data-model.md)。 |
| 测试 | `playwright-core` 浏览器回归脚本（`tests/*.mjs`） | `npm test`、`test:core`、`test:storage` |

状态由各模块 hook 管理。对收纳备份、持久化记录和服务端输入使用共享的 Zod 校验。

## 2. 目录与职责

```text
apps/design-preview/src/
  main.tsx              # 启动；懒加载控制台外壳 CorePreview 与归档 A/B 探索稿 App（使用 motion）
  CorePreview.tsx       # 外壳：入口 → 总览 → 模块路由（hash）、底部导航
  entry/                # VESPER、账号状态订阅与称呼管理
  overview/             # 模块总览：全局搜索、快捷操作、最近活动、模块卡片
  wardrobe/             # 我的衣橱：WardrobeModule（衣物/形象/穿搭）、useWardrobe、wardrobeDb
  storage/              # StorageWorkspace、RoomView、studioScene、FurnitureGallery、inventory、storageDatabase
  house/                # 湖畔居、户型编辑器、结构几何、漫游与导出
  system/
    hud.css             # 共享 Token 与组件类（.ml-hud、.hud-panel、.dialog 等）
    worlds.css          # [data-world="deep-space" | "cozy"] 世界 Token 覆盖（含 --hud-radius）
    feedback.tsx        # 统一状态：EmptyState、ErrorState、Skeleton、useToast
    WorldBackdrop.tsx   # 世界背景 canvas（星空 / 暖色浮尘），支持 reduced 静态模式
    CoreMark.tsx        # 品牌标识（顶栏、入口）
  components.tsx        # Icon、Modal、Photo 等基础组件
```

规则：

- 模块之间不互相 import 内部文件；外壳通过各模块导出的读取 / 搜索函数获取全局搜索与最近活动数据。
- 颜色、圆角、阴影只来自 `hud.css` / `worlds.css` 的 Token（[Design System v2](../design/design-system.md)）；模块 CSS 不写第二套颜色。
- 加载、空、错误、Toast 只用 `system/feedback.tsx`，不各自实现。

## 3. 路由

hash 路由，由 `CorePreview.tsx` 解析：

| 路由 | 屏幕 |
| --- | --- |
| `#arrival`（默认） | VESPER 入口 |
| `#space` | 模块总览 |
| `#wardrobe`、`#wardrobe/avatar`、`#wardrobe/outfit` | 我的衣橱：衣物 / 形象 / 穿搭 |
| `#storage`、`#home` | 我的家，直接显示湖畔居 |
| `#storage/manage` | 房间管理，保留暖木或实景房间、家具画廊与数据工具 |
| `#storage/plan` | 户型设计，包含本机识别户型、实景分析、平面图、三维预览、漫游与 GLB 导出 |
| `#wardrobe/new`、`#wardrobe/item/<id>` | 意图：加衣物、打开衣物详情 |
| `#storage/new`、`#storage/locate/<room>/<drawer>/<item>` | 意图：记一件、定位物品（`<item>` 可省略） |

- 意图路由读取后用 `history.replaceState` 规范化回基础 hash（如 `#wardrobe`），刷新或返回不会重复触发。
- 旧链接 `#avatar`、`#outfit` 改写为 `#wardrobe/avatar`、`#wardrobe/outfit`。
- 入口焦点移至核心按钮。漫游时焦点进入场景，按 Esc 或点「退出漫游」回到三维预览。
- `StorageWorkspace` 复用同一个 `useHome` 存储层，按路由加载住宅或编辑器。户型编辑器有未保存更改时通过 `mylife:before-route` 和 `beforeunload` 保护草稿。读写前按当前账号和版本核对。
- ≤ 720px 显示底部导航 `nav[aria-label="模块导航"]`（总览 / 衣橱 / 我的家），顶栏「模块总览」链接隐藏。住宅与户型编辑器全屏时使用自己的返回入口。

## 4. 加载与性能

- **户型图识别**　`house/recognition` 负责纸面透视校正、按比例提取线段、构建闭合房间和洞口候选。识别图最长边限制在 1600 像素，优先用 Worker 处理，无 Worker 时使用本机同步算法。
- **实景分析**　`house/vision` 在浏览器解码照片和视频，按画面差异选帧，按需从应用资源加载 NanoDet 和 ONNX Runtime Web。推理由独立 Worker 使用单线程 WebAssembly 完成。单文件构建内嵌模型和运行库。退出时停止推理并释放临时媒体资源。

- **模块懒加载**：`main.tsx` 懒加载 `CorePreview`；衣橱（`WardrobeModule`）与我的家（`StorageWorkspace`）各自 `React.lazy` 成独立 chunk，进入模块时加载；指针悬停或聚焦模块链接时预取对应 chunk。
- **Three.js** 按需进入住宅与房间管理。平面图使用 SVG，进入三维时加载 `Shell`，开始导出才加载 `GLTFExporter`。光照体积按图纸尺寸与复杂度限制采样数量。键盘或摇杆停止时不持续渲染。
- **归档页**：A/B 探索稿 `App` 懒加载，主路由不下载 `motion`。
- **世界背景帧率**：`WorldBackdrop` 的 `activity` —— 入口 `live`（全帧率）、总览 `calm`（约 20fps）、模块工作区 `still`（只绘一帧，星云 CSS 漂移同时停止）；减少动态效果或标签页隐藏时停止渲染循环。
- **3D 回退**　房间管理在 WebGL 失效时切换到画廊。湖畔居保留搜索、清单和房间管理入口。三维预览失败时仍可使用平面图。减少动态时跳过镜头插值和抽屉动画。静止时停止连续渲染，卸载时释放场景资源。
- **图片**：上传时在本机压缩（衣物主图 ≤ 1400px、缩略图 480px；形象缩略图 360px；优先 WebP），列表只用缩略图并 `loading="lazy"`；Blob URL 在卸载时释放。
- 预算与检查方法见 [Motion System](../design/motion-system.md) 与[设计验收](../design/design-acceptance.md)。

## 5. 本机存储

| 位置 | 名称 | 内容 |
| --- | --- | --- |
| IndexedDB | `mylife-wardrobe` | 仓库 `garments`、`avatars`、`outfits`（keyPath `id`），`meta`（键 `meta`：示例标记、当前形象、穿搭草稿） |
| IndexedDB | `mylife-home-storage` | 仓库 `homes`，键 `home`：整份 Home 文档（含 `revision`） |
| localStorage | `mylife.profile` | 本机资料 `{ name, createdAt }`，仅用于称呼，不是认证 |

- 读改写在同一事务内完成；失败时抛出可读错误，由界面显示「无法保存到本机」并允许重试。
- 多标签页：各模块用同名 BroadcastChannel（`mylife-wardrobe`、`mylife-home-storage`）通知其他标签页重新读取。
- 数据结构见[数据模型](data-model.md)。

## 6. 世界与主题

- 屏幕 / 模块根节点设置 `data-world`：入口、总览、衣橱为 `deep-space`，收纳箱为 `cozy`。
- 弹窗、菜单、Toast 通过 Portal 渲染时携带触发源的 `data-world`。
- 减少动态效果：跟随系统 `prefers-reduced-motion`，并支持站内开关（`data-reduced-motion="true"`）。

## 7. 站点与单文件构建

站点从 `/api/session` 读取会话，`src/cloud.ts` 处理同源请求、版本冲突与权限失效。业务状态更新须通过当前身份与版本检查。`scripts/build-standalone.mjs` 直接从相同源码构建独立 HTML，内嵌资源、设置内容安全策略并隔离存储。单文件预览不读写站点 API。见[系统架构](system-architecture.md)。
