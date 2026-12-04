# MyLife HUD 视觉系统 v2

状态：已在 `apps/design-preview` 落地，是应用外壳及全部模块的唯一视觉来源。
实现：[`src/system/hud.css`](../../../apps/design-preview/src/system/hud.css)（Token + 共享组件类）、[`components.tsx`](../../../apps/design-preview/src/components.tsx)（线性图标）。

> 本文档取代 [Design System v1.1](design-system.md) 中关于应用内界面（外壳、模块工作区）的颜色、字体、形状规定。v1.1 仍作为 A/B 首页探索稿（`/design-preview?direction=a|b`）的归档基线保留。

## 1. 定位

深色「光启控制台」：深墨蓝底、细钢灰线框、青色交互信号、琥珀色能量主操作。界面是一块**仪表外壳**，照片、全息图、像素房间等是被外壳**取景的内容画面**。

三条规则：

1. **只用语义 Token。** 模块 CSS 只引用 `--hud-*`，不声明私有颜色、字体、圆角、阴影。
2. **交互信号全局唯一。** 焦点、选中、链接、可交互提示一律 `--hud-accent`（青）；主操作、收藏、点火一律 `--hud-energy`（琥珀）。
3. **模块识别只用 `--module-tint`。** 每个模块一个识别色，只用于：模块卡片光晕、内容舞台聚光、面板顶部刻度线、模块标题图标。不得用于按钮或选中态。

## 2. 模块结构

| 级别 | 名称 | 路由 | 分区 | 识别色 `--module-tint` |
| --- | --- | --- | --- | --- |
| 外壳 | 光启核心 → 模块总览 | `#arrival` → `#space` | — | — |
| 模块 | 我的衣橱 | `#wardrobe` | 衣物 `#wardrobe`、形象 `#wardrobe/avatar`、穿搭 `#wardrobe/outfit` | 青 `#7BE8F0` |
| 模块 | 我的收纳箱 | `#storage` | 房间 → 柜子 → 抽屉（场景内导航） | 琥珀 `#FFB05E` |

旧链接 `#avatar`、`#outfit` 自动改写为 `#wardrobe/avatar`、`#wardrobe/outfit`。新增模块时：在 `modules` 中加一项，在 `hud.css` 加一条 `[data-module="<id>"] { --module-tint: … }`，其余样式全部复用。

所有模块页使用同一外壳：

```
┌ 顶栏 ─ MyLife │ ◇ 模块名（h1）··················· [▦ 模块总览] [≡] ┐
│ 分区栏 / 场景工具条（.hud-seg + .hud-glass）                         │
│ 工作区：.hud-panel（面板型）或 .hud-stage（全幅场景型）               │
└────────────────────────────────────────────────────────────────────┘
```

- 进入模块后隐藏底部步骤导航，把高度让给工作区；返回统一使用顶栏右侧「模块总览」。
- 「我的衣橱」三个分区共享状态（收藏、搭配），分区之间互相链接：衣物「去搭配」、形象「用于穿搭」、穿搭「更换形象 / 选择衣物」。

## 3. Token

### 3.1 表面与线条

| Token | 值 | 用途 |
| --- | --- | --- |
| `--hud-bg` | `#090F14` | 页面底色 |
| `--hud-bar` | 105° `#111B22 → #0B1218 → #0E171E` | 顶栏、底栏 |
| `--hud-surface` | 130° `#1E2D36 → #101B22 → #17242D` | 面板（`.hud-panel`） |
| `--hud-surface-flat` | `#101B22` | 列表头、工具按钮底 |
| `--hud-surface-raised` | `#13212B` | 弹窗 |
| `--hud-glass` | `rgb(9 17 23 / .86)` + `blur(10px)` | 浮在内容画面上的面板（`.hud-glass`） |
| `--hud-field` | `#0A141A` | 输入框 |
| `--hud-hover` / `--hud-selected` | `#152A33` / `#142E37` | 悬停 / 选中底 |
| `--hud-line` / `-strong` / `-control` | `#31434C` / `#4B6471` / `#5B919E` | 分隔线 / 面板边框 / 可操作控件边框 |

### 3.2 文字与信号

| Token | 值 | 用途 |
| --- | --- | --- |
| `--hud-text-strong` | `#EEF8FA` | 页面标题 |
| `--hud-text` | `#E3F6F7` | 正文 |
| `--hud-text-muted` | `#A0B2BA` | 说明、未选中标签 |
| `--hud-text-faint` | `#7F939C` | 眉标、快捷键 |
| `--hud-accent` | `#7BE8F0` | 焦点环、选中、链接 |
| `--hud-energy` | `#FFB05E`（渐变 `#FFC982 → #F6A858`，前景 `#261706`） | 主操作、收藏 |
| `--hud-danger` / `--hud-success` | `#FF9F90` / `#9FE0B0` | 危险操作、成功 |

正文与 muted 文字在 `--hud-surface-flat` 上的对比度分别约 15:1 与 8:1；`--hud-text-faint` 只用于非必要辅助信息。

### 3.3 字体、形状、动效

- 字体：`Geist Variable` + 中文系统回退（Noto Sans SC / PingFang SC / 微软雅黑）。
- 字号：display `clamp(52px, 6.3vw, 104px)`、page `clamp(34px, 4.1vw, 68px)`、title `clamp(1.15rem, 1.8vw, 1.8rem)`、heading `1.08rem`、body `.94rem`、label `.86rem`、caption `.76rem`。
- 形状：直角为主（`--hud-radius: 2px`）；主操作右下切角 `--hud-notch: 10px`；面板顶部 44px 识别刻度线。
- 触控目标 ≥ 44px（`--hud-target`），紧凑按钮 36px 仅用于工具条。
- 动效：`--hud-ease: cubic-bezier(.2,.7,.2,1)`，快 `.2s`，面板 `.35s`；`data-reduced-motion="true"` 时全部停止。

## 4. 共享组件类

| 类 | 说明 | 使用处 |
| --- | --- | --- |
| `.hud-panel` | 渐变面板 + 立体阴影 + 识别刻度线 | 模块卡片、衣橱工作面板 |
| `.hud-glass` | 半透明玻璃浮层 | 收纳箱工具条、检查器、操作坞、搜索结果 |
| `.hud-stage` | 网格底 + 模块色聚光，用于取景内容画面 | 模块卡片视窗、收纳箱 3D 舞台 |
| `.hud-btn` + `--primary` / `--secondary` / `--ghost` / `--danger` / `--icon` / `--sm` | 统一按钮 | 全部 |
| `.hud-seg` | 分段控件，选中为青色下划线（`aria-pressed` 或 `aria-current="page"`） | 衣橱分区、衣物筛选、形象视图、收纳箱建造/找物 |
| `.hud-form` | 表单网格；内部 input / select / textarea 自动套用字段样式 | 收纳箱物品、房间设置、总览筛选 |
| `.hud-row` | 列表行 | 抽屉物品、搜索结果、全屋总览 |
| `.hud-chip`（`--signal`） | 小标签 | 衣橱状态、示例、定位 |
| `.hud-eyebrow` / `.hud-kbd` | 眉标 / 快捷键 | 路径、快捷键提示 |
| `.dialog`（在 `.ml-hud` 内） | 统一深色弹窗 | 所有模块弹窗一律 `theme="dark"` |

图标：统一 24px 网格、1.75 线宽、圆头线性 SVG（`<Icon name=… />`）。收纳箱工具栏的像素图标已换为线性图标：木地板 `floor`、青石 `stone`、花墙板 `wall`、木格窗 `window`、盆栽 `plant`、提灯 `lantern`、斗柜 `cabinet`、拆除 `erase`。

## 5. 内容画面

以下属于内容，不受外壳配色约束，但必须放在 `.hud-stage` 或 `.work-media` 里取景：

- 衣物、人物摄影；
- 模块全息图（`module-holograms.webp`）；
- 收纳箱 3D 像素房间、家具贴图、模块卡片缩略图（`room-card.webp`）。

外壳不得为配合内容而改变颜色；内容也不得把 UI 控件画进画面里。

## 6. 验收

- `npm run build`、`npm run test:core`、`npm run test:storage` 通过。
- 两个模块的顶栏、分区/工具条、按钮、分段控件、弹窗、焦点环在截图中视觉一致。
- 新增或修改模块样式时，搜索 `#[0-9a-f]{3,8}`：模块 CSS 中只允许出现在内容画面相关规则中。
