# 前端架构

状态：**现行（P1 本机前端版）**。实现位于 `apps/design-preview/`：React 19 + Vite 7 + TypeScript，纯前端、local-first，无后端请求。文件名以仓库实际为准，本文描述职责与边界。

## 1. 技术栈

| 类别 | 选择 | 说明 |
| --- | --- | --- |
| 框架 | React 19、TypeScript 5.9、Vite 7 | `npm run typecheck` / `build` 为准入门槛 |
| 3D | three.js（版本锁定） | 由 `vite.config.ts` 的 `build.rollupOptions.output.manualChunks` 拆成独立 `three` chunk，**只随收纳箱加载**。VESPER 核心是纯内联 SVG（`entry/VesperEntry.tsx` 的 `ArcReactor`），背景是 2D canvas（`WorldBackdrop`），均无位图、不依赖 three.js。若入口将来改为 three.js 场景，须同样懒加载、不进入首包 |
| 动效 | CSS 过渡 + canvas | 主路由不加载 `motion`；`motion` 只被懒加载的归档 A/B 探索稿 `App` 使用。模式与预算见 [Motion System](../design/motion-system.md) |
| 字体 | `@fontsource-variable/geist`、`inter` | WOFF2 自托管 |
| 存储 | IndexedDB（业务数据）、localStorage（本机资料） | 见第 5 节 |
| 测试 | `playwright-core` 浏览器回归脚本（`tests/*.mjs`） | `npm test`、`test:core`、`test:storage` |

不引入 Tailwind、shadcn、TanStack Query、Zustand；当前没有服务端数据，状态留在模块 hook 内。后端阶段再按需评估。

## 2. 目录与职责

```text
apps/design-preview/src/
  main.tsx              # 启动；懒加载控制台外壳 CorePreview 与归档 A/B 探索稿 App（使用 motion）
  CorePreview.tsx       # 外壳：入口 → 总览 → 模块路由（hash）、底部导航
  entry/                # VESPER 入口（ArcReactor 内联 SVG 核心）与本机资料（mylife.profile）
  overview/             # 模块总览：全局搜索、快捷操作、最近活动、模块卡片
  wardrobe/             # 我的衣橱：WardrobeModule（衣物/形象/穿搭）、useWardrobe、wardrobeDb
  storage/              # 我的收纳箱：StorageWorkspace、RoomView、roomScene（three.js）、inventory、storageDatabase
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
| `#storage` | 我的收纳箱 |
| `#wardrobe/new`、`#wardrobe/item/<id>` | 意图：加衣物、打开衣物详情 |
| `#storage/new`、`#storage/locate/<room>/<drawer>/<item>` | 意图：记一件、定位物品（`<item>` 可省略） |

- 意图路由读取后用 `history.replaceState` 规范化回基础 hash（如 `#wardrobe`），刷新或返回不会重复触发。
- 旧链接 `#avatar`、`#outfit` 改写为 `#wardrobe/avatar`、`#wardrobe/outfit`。
- 切屏后焦点移到新屏幕 h1（入口为核心按钮）。
- ≤ 720px 显示底部导航 `nav[aria-label="模块导航"]`（总览 / 衣橱 / 收纳箱），顶栏「模块总览」链接隐藏。

## 4. 加载与性能

- **模块懒加载**：`main.tsx` 懒加载 `CorePreview`；衣橱（`WardrobeModule`）与收纳箱（`StorageWorkspace`）各自 `React.lazy` 成独立 chunk，进入模块时加载；指针悬停或聚焦模块链接时预取对应 chunk。
- **three.js**：`manualChunks` 拆出 `three` chunk，只随收纳箱下载，版本不变时可长期缓存。
- **归档页**：A/B 探索稿 `App` 懒加载，主路由不下载 `motion`。
- **世界背景帧率**：`WorldBackdrop` 的 `activity` —— 入口 `live`（全帧率）、总览 `calm`（约 20fps）、模块工作区 `still`（只绘一帧，星云 CSS 漂移同时停止）；减少动态效果或标签页隐藏时停止渲染循环。
- **3D 兜底**：场景就绪前显示同尺寸占位；WebGL 不可用或减少动态效果时只显示静态画面，渲染循环停止。离开模块或页面隐藏时暂停渲染并释放资源。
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

## 7. 后续阶段

后端阶段新增 API client 层（模块 hook 通过 service 访问服务端，组件不直接请求第三方 AI）、会话状态与本机数据迁移；届时再评估服务端缓存方案。AI 调用只经后端适配层，浏览器不持有密钥。见[系统架构](system-architecture.md)。
