# MyLife Design System v2（HUD 外壳 + 模块世界）

状态：**现行规范**。由已落地的 HUD 视觉系统（`apps/design-preview`）整理而来，包含 `data-world` 世界层。取代 [Design System v1.1](archive/design-system-v1.1.md) 与原「HUD 视觉系统 v2」独立文档。**色值以代码为准**：本文 Token 表与实现保持一致，修改时先改代码再同步本文。

实现参考：[`hud.css`](../../../apps/design-preview/src/system/hud.css)（共享 Token + `deep-space` 默认值 + 共享组件类）、[`worlds.css`](../../../apps/design-preview/src/system/worlds.css)（世界层覆盖与背景）、[`components.tsx`](../../../apps/design-preview/src/components.tsx)（线性图标）。标注「规划中」的 Token 尚未在代码中存在，不得在模块 CSS 中引用。

## 1. 结构与规范归属

```text
原始色板（--hud-ink-*、--hud-cyan-400 …，只被语义 Token 引用）
  └ 共享 Token：字体、字号、间距、尺寸、动效 —— 所有世界相同
      └ 世界层 [data-world="deep-space" | "cozy"]：表面、线条、文字、信号、阴影、圆角、背景
          └ 模块识别 [data-module] → --module-tint：只用于识别装饰
```

| 内容 | 唯一来源 |
| --- | --- |
| 方向与禁区 | [设计哲学 v2](design-philosophy.md) |
| Token、世界层、共享组件类、图标、内容画面 | 本文 |
| 组件结构、变体与状态 | [组件规范](component-spec.md) |
| 断点、容器、底部导航 | [响应式规范](responsive-guidelines.md) |
| 动画模式、3D 预算、降级 | [Motion System](motion-system.md) |
| 入口登录屏与模块总览 | [入口与模块总览规范](entry-overview-spec.md) |
| 验收与对比度证据 | [设计验收](design-acceptance.md) |

三条硬规则：

1. **只用语义 Token。** 模块 CSS 只引用 `--hud-*` / `--world-*` / `--module-tint`，不声明私有颜色、字体、圆角、阴影。HEX 只允许出现在 Token 定义与内容画面规则中。
2. **语义信号全局一致。** `--hud-accent` = 焦点、选中、链接、可交互提示；`--hud-energy` = 主操作、收藏、点火。色值由世界决定，含义不变。
3. **世界不改组件结构。** 世界层只覆盖颜色、阴影、圆角和背景 Token；尺寸、字体、间距、动效与行为只在共享层定义。

## 2. 模块、世界与路由

路由为 hash 路由（实现：`CorePreview.tsx`）。

| 级别 | 名称 | 路由 | `data-world` | `--module-tint` |
| --- | --- | --- | --- | --- |
| 外壳 | 入口（VESPER 登录屏） | `#arrival` | `deep-space` | — |
| 外壳 | 模块总览 | `#space` | `deep-space` | — |
| 模块 | 我的衣橱 | `#wardrobe`（衣物）、`#wardrobe/avatar`（形象）、`#wardrobe/outfit`（穿搭） | `deep-space` | `#7be8f0`（`--hud-cyan-400`） |
| 模块 | 我的收纳箱 | `#storage`（房间 → 柜子 → 抽屉为场景内导航） | `cozy` | `#e7843d`（cozy 世界内） |

意图路由（打开后通过 `history.replaceState` 规范化回所属基础 hash，不留在历史记录中）：

| 路由 | 作用 |
| --- | --- |
| `#wardrobe/new` | 打开「加衣物」 |
| `#wardrobe/item/<id>` | 打开指定衣物详情 |
| `#storage/new` | 打开「记一件」 |
| `#storage/locate/<room>/<drawer>/<item>` | 切到房间、打开抽屉并高亮物品（`<item>` 可省略） |

- 旧链接 `#avatar`、`#outfit` 自动改写为 `#wardrobe/avatar`、`#wardrobe/outfit`。
- `data-world` 设在屏幕 / 模块根节点；总览中的模块卡片只在卡片媒体区（`.module-window`）预览各自世界，卡片外壳仍属总览的 `deep-space`。
- 新增模块：在模块注册表加一项，选择已有世界或新增一个世界块（须补齐第 4 节全部 Token 并通过对比度检查），再加一条 `[data-module="<id>"] { --module-tint: … }`。

所有模块页使用同一外壳：

```text
┌ 顶栏 ─ MyLife │ ◇ 模块名（h1）··················· [▦ 模块总览] ┐
│ 分区栏 / 场景工具条（.hud-seg + .hud-glass）                    │
│ 工作区：.hud-panel（面板型）或 .hud-stage（全幅场景型）          │
└───────────────────────────────────────────────────────────────┘
（≤ 720px：顶栏「模块总览」链接隐藏，改用底部导航，见响应式规范）
```

「我的衣橱」三个分区共享状态（收藏、搭配草稿），分区之间互相链接：衣物「去搭配」、形象「用于穿搭」、穿搭「更换形象 / 选择衣物」。

## 3. 共享 Token（所有世界相同）

### 3.1 字体与字号

- 字体：`--hud-font: 'Geist Variable', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif`。
- 字号：display `clamp(52px, 6.3vw, 104px)`、page `clamp(34px, 4.1vw, 68px)`、title `clamp(1.15rem, 1.8vw, 1.8rem)`、heading `1.08rem`、body `.94rem`、label `.86rem`、caption `.76rem`。
- 字重：heading 650、display 740；display 英文字距 `-.055em`，中文不加负字距。
- 单页一个 h1；输入文字不小于 body；允许 200% 文字放大，不锁缩放。字体 WOFF2 自托管 + `font-display: swap`。

### 3.2 尺寸与间距

| Token | 值 | 用途 |
| --- | --- | --- |
| `--hud-notch` | 10px | 主操作右下切角 |
| `--hud-tick` | 44px | 面板顶部识别刻度线长度 |
| `--hud-target` | 44px | 触控目标最小宽高 |
| `--hud-control` | 40px | 桌面紧凑控件；36px 仅用于工具条，且外围命中区仍 ≥ 44px |
| `--hud-gap-1/2/3/4/6` | 4 / 8 / 12 / 16 / 24px | 间距刻度 |
| `--hud-inset` | `clamp(20px, 4.3vw, 84px)` | 页面左右内边距 |

圆角 `--hud-radius` / `--hud-radius-field` 属于世界 Token，见 4.1。

### 3.3 动效与叠层

- 曲线 `--hud-ease: cubic-bezier(.2,.7,.2,1)`；时长 `--hud-fast: .2s`、`--hud-panel: .35s`。模式与 3D 预算见 [Motion System](motion-system.md)。
- `data-reduced-motion="true"` 或系统 reduce 时，过渡与渲染循环停止，显示静态画面。

叠层顺序（从低到高）：世界背景 / 3D 画布 → 工作区内容 → 顶栏、底部导航、场景工具条 → 菜单、搜索结果浮层 → 遮罩 + 弹窗 → Toast。当前实现直接写 `z-index`（如 Toast 区 `30`）；`--hud-z-*` 叠层 Token **规划中**。不得用 9999 修叠层；场景画布不得压住弹层。

### 3.4 焦点环

- 当前实现：`.ml-hud :focus-visible` 为 2px `--hud-accent` 实线（`outline-offset: -2px`）；主操作按钮内为 3px `--hud-primary-ring`（`outline-offset: -5px`）。不被 overflow 裁切，不因选中、错误而移除。
- **规划中**：双色焦点环（`--hud-focus` + 外侧衬圈 `--hud-focus-halo`），用于在照片、3D 画布等复杂背景上进一步保证可见性；落地前不得引用这两个 Token。

## 4. 世界层 Token

`deep-space` 的值来自 `hud.css` 的 `.ml-hud` 默认值，`worlds.css` 中 `[data-world="deep-space"]` 只覆盖背景与半透明表面；`cozy` 在 `worlds.css` 中完整覆盖下表 Token。

### 4.1 表面、线条、阴影、圆角

| Token | `deep-space` | `cozy` | 用途 |
| --- | --- | --- | --- |
| `--hud-bg` | `#03070b` | `#f3dfbd` | 背景未就绪时的底色 |
| `--hud-bar` | 105° `rgb(10 18 24 / .78) → rgb(6 12 17 / .7)` | 180° `#74492b → #5b3820`（深木顶栏，见 4.3） | 顶栏、底部导航 |
| `--hud-surface` | 130° `rgb(30 45 54 / .78) → rgb(14 24 31 / .84) → rgb(22 34 42 / .8)` + 面板 `blur(8px)` | 160° `#fdf3de → #f4e3c2`（羊皮纸） | 面板 `.hud-panel` |
| `--hud-surface-flat` | `rgb(14 25 32 / .86)` | `#f7e9cc` | 列表头、工具按钮底 |
| `--hud-surface-raised` | `#13212b` | `#fcf2dd` | 弹窗 |
| `--hud-glass` | `rgb(7 14 19 / .78)` | `rgb(252 242 221 / .94)`（无 backdrop blur） | 浮在场景上的面板 `.hud-glass` |
| `--hud-field` | `#0a141a` | `#fffaf0` | 输入框 |
| `--hud-hover` / `--hud-selected` | `#152a33` / `#142e37` | `#f0dcb4` / `#f5e6c6` | 悬停 / 选中底 |
| `--hud-media` | 径向 `#243a46 → #111e26` | 径向 `#fbefd6 → #efd8ae` | 图片容器底 |
| `--hud-line` | `#31434c` | `#dcc195` | 装饰分隔线 |
| `--hud-line-strong` | `#4b6471` | `#bf9663` | 面板边框 |
| `--hud-line-control` | `#5b919e` | `#9a7148` | 可操作控件边框 |
| `--hud-shadow-panel` | `inset 0 1px #83959e45, 3px 4px #1b2932, 4px 5px #4b647177, 8px 11px 19px #0005` | `0 2px 0 #bf9663, 0 10px 24px rgb(70 40 18 / .22)` | 面板立体感 |
| `--hud-shadow-float` | `inset 0 1px #83959e2e, 0 10px 28px #0009` | `0 3px 0 rgb(150 105 60 / .45), 0 10px 24px rgb(70 40 18 / .25)` | 浮层、弹窗 |
| `--hud-scrim` | `rgb(2 6 9 / .72)` | `rgb(52 30 14 / .5)` | 模态遮罩 |
| `--hud-radius` / `--hud-radius-field` | 2px / 3px | 8px / 6px | 面板、按钮、弹窗 / 输入框圆角；只能通过 Token 改变 |
| `--hud-scheme` / `color-scheme` | `dark` | `light` | 原生控件配色 |

### 4.2 文字与信号

| Token | `deep-space` | `cozy` | 用途 |
| --- | --- | --- | --- |
| `--hud-text-strong` | `#eef8fa` | `#2b1b0f` | 页面标题 |
| `--hud-text` | `#e3f6f7` | `#3f2b1c` | 正文 |
| `--hud-text-muted` | `#a0b2ba` | `#684e37` | 说明、未选中标签 |
| `--hud-text-faint` | `#7f939c` | `#7a5d42` | 眉标、快捷键；不放在 hover / selected 底上 |
| `--hud-accent` / `--hud-accent-soft` | `#7be8f0`（冷青）/ `rgb(123 232 240 / .14)` | `#22665a`（池塘青）/ `rgb(34 102 90 / .14)` | 焦点、选中、链接、可交互提示 |
| `--hud-energy` | `#ffb05e` | `#a8531d` | 收藏、点火等能量信号（当前只用于衣橱收藏态，属 deep-space；cozy 值为备用） |
| `--hud-energy-gradient` | 115° `#ffc982 → #f6a858` | 115° `#f7b56c → #e7843d` | 主操作按钮底 |
| `--hud-energy-fg` | `#261706` | `#2b1606` | 主操作文字 |
| `--hud-primary-ring` | `#18363a` | `#fff3d6` | 主操作按钮焦点环 |
| `--hud-danger` / `--hud-danger-soft` | `#ff9f90` / `#3a2422` | `#a8402b` / `#f6d6c9` | 危险（须配文字或图标） |
| `--hud-success` | `#9fe0b0` | `#2f6b39` | 成功（须配文字或图标） |
| `--hud-focus` / `--hud-focus-halo` | 规划中 | 规划中 | 双色焦点环，见 3.4 |
| `--hud-energy-edge` | 规划中 | 规划中 | cozy 主操作边线（用于提升按钮轮廓对比度） |

### 4.3 cozy 木质顶栏与底部导航

cozy 的顶栏 `.hud-header` 与移动端底部导航 `.hud-tabbar` 同为深木色，在 `:is(.hud-header, .hud-tabbar)` 作用域内反白覆盖：`--hud-text #fbefd6`、`--hud-text-strong #fff7e6`、`--hud-text-muted #f0d8b4`、`--hud-line #8d603c`、`--hud-line-strong #a87a52`、`--hud-hover #7d5232`、`--hud-accent #ffd27a`、`--hud-accent-soft #462a16`（深木凹槽，用于底部导航当前项）；顶栏阴影 `0 3px 0 #3e2513, 0 6px 14px rgb(40 20 8 / .35)`，底部导航阴影 `0 -2px 0 #3e2513, 0 -6px 14px rgb(40 20 8 / .28)`。面板刻度线 `::before` 保持 2px 圆角。

### 4.4 背景 Token

| Token | `deep-space` | `cozy` |
| --- | --- | --- |
| `--world-sky` | 径向 `#0b1a24 → #04080d → #010204`（底部发光的深空） | 180° `#ffdca6 → #f9b984 → #e48d72 → #9b6a86`（黄昏） |
| `--world-nebula` | 青、琥珀、蓝三团低透明度星云径向渐变，60s 缓慢漂移 | 右上暖色太阳光晕 + 两条浅色云带 |

- 背景由 `WorldBackdrop`（`--world-sky` + `--world-nebula` + canvas 星场 / 浮尘）绘制；模块工作区中星云漂移停止，减少动态效果时全部静止。
- 场景内容（VESPER 核心为内联 SVG；收纳箱为 three.js 像素小屋）属于第 7 节「内容画面」，不设 Token。
- 正文不得直接放在 `--world-sky` 或 3D 画布上；必须放在 `.hud-panel` / `.hud-glass` 等高不透明衬底内。

### 4.5 对比度证据

按上表实际色值计算（WCAG 2.x 相对亮度；半透明表面按叠加在 `--hud-bg` / 天空上的结果计算）。

| 检查对象 | `deep-space` 最不利 | `cozy` 最不利 | 门槛 | 结论 |
| --- | --- | --- | --- | --- |
| text / 全部表面 | 12.73（selected） | 9.91（hover） | 4.5 | 通过 |
| text-muted / 全部表面 | 6.49（selected） | 5.71（hover） | 4.5 | 通过 |
| text-faint / 非 hover、selected 表面 | 4.89（surface 首停点） | 4.64（bg） | 4.5 | 通过；在 selected 上 deep-space 4.44、在 hover 上 cozy 4.49，**不得放在 hover / selected 底上** |
| accent / 全部表面 | 9.92（selected） | 5.01（hover） | 4.5 | 通过 |
| danger / 全部表面 | 7.19（selected） | 4.54（hover） | 4.5 | 通过 |
| success / 全部表面 | 9.33（selected） | 4.75（hover） | 4.5 | 通过 |
| energy-fg / energy 渐变 | 8.83（`#f6a858`） | 6.36（`#e7843d`） | 4.5 | 通过 |
| energy（图标）/ 表面 | 8.29（surface 首停点）—— 收藏态实际使用处 | 3.98（hover）；作为文字时 bg 4.11、surface 末端 4.24、selected 4.34、flat 4.46 < 4.5 | 3（非文字）/ 4.5（文字） | 通过（作为图标）；cozy energy **不得作为正文文字** |
| line-control / 全部表面 | 4.06（selected） | 3.23（hover） | 3 | 通过 |
| cozy 顶栏文字 / 深木 | — | muted 5.56、accent 5.40 | 4.5 | 通过 |
| 底部导航 `.hud-tabbar` 文字 / `--hud-bar` | muted 8.74；当前项 accent / accent-soft 9.90 | muted 5.56（`#74492b`）；当前项 accent / `#462a16` 9.20 | 4.5 | 通过 |

「全部表面」= bg、surface 渐变各停点、surface-flat、surface-raised、glass、field、hover、selected（及 cozy 顶栏与底部导航单独计算）。修改任一色值必须重算并更新本表与[设计验收](design-acceptance.md)。

## 5. 共享组件类

| 类 | 说明 | 使用处 |
| --- | --- | --- |
| `.hud-panel` | 渐变面板 + 立体阴影 + 识别刻度线 | 模块卡片、衣橱工作面板、收纳箱检查器 |
| `.hud-glass` | 半透明浮层 | 场景工具条、操作坞、搜索结果 |
| `.hud-stage` | 网格底 + 模块色聚光，取景内容画面 | 模块卡片视窗、收纳箱 3D 舞台 |
| `.hud-btn` + `--primary` / `--secondary` / `--ghost` / `--danger` / `--icon` / `--sm` | 统一按钮 | 全部 |
| `.hud-seg` | 分段控件，选中为 accent 下划线（`aria-pressed` 或 `aria-current="page"`） | 衣橱分区、筛选、收纳箱建造/找物 |
| `.hud-form` | 表单网格；内部 input / select / textarea 自动套用字段样式 | 物品、衣物、房间设置、入口卡 |
| `.hud-row` | 列表行 | 抽屉物品、搜索结果、全屋总览、最近活动 |
| `.hud-chip`（`--signal`） | 小标签 | 状态、示例、定位 |
| `.hud-eyebrow` / `.hud-kbd` | 眉标 / 快捷键 | 路径、快捷键提示 |
| `.hud-tabbar` | 移动端底部导航（≤ 720px） | 外壳 |
| `.dialog` | 统一弹窗，继承触发源的 `data-world` | 所有模块弹窗 |

组件状态与尺寸细则见[组件规范](component-spec.md)。统一的加载 / 空 / 错误 / Toast 组件见 `system/feedback.tsx`。

## 6. 图标

统一 24px 网格、1.75 线宽、圆头线性 SVG（`<Icon name=… />`），两个世界共用同一套图标，颜色继承 `currentColor`。收纳箱工具：木地板 `floor`、青石 `stone`、花墙板 `wall`、木格窗 `window`、盆栽 `plant`、提灯 `lantern`、斗柜 `cabinet`、拆除 `erase`。

## 7. 内容画面

以下属于内容，不受外壳配色约束，但必须放在 `.hud-stage` 或媒体容器里取景：

- 衣物、人物摄影与形象参考照；
- 模块全息图、VESPER 能量核心（内联 SVG `ArcReactor`）、品牌标识（`system/CoreMark.tsx`）；
- 收纳箱 3D 像素房间、家具贴图、模块卡片缩略图。

外壳不得为配合内容改色；内容不得把 UI 控件画进画面；照片不加滤镜或混合模式。

## 8. 实现契约

- 根节点 `.ml-hud` 定义共享 Token 与 `deep-space` 默认值；屏幕 / 模块根节点设置 `data-world`；`[data-world]` 块只覆盖第 4 节 Token。
- Portal（弹窗、菜单、Toast）必须把触发源的 `data-world` 带到弹层根节点，不从 `body` 猜测。
- 不以全局 opacity 模拟 hover / pressed；禁用态可降不透明度，但原因说明文字保持正常对比度。
- 运行时 Token 只在 `hud.css` / `worlds.css` 定义；若引入组件库，只做别名，不维护第二套色值。

## 9. 待确认 / 待处理事项

| ID | 现状 | 需确认 / 处理 |
| --- | --- | --- |
| V2-01 | cozy 面板为浅色羊皮纸 + 深棕文字，顶栏为深木 | 是否保持（更有「星露谷」感）或改为深胡桃木面板 |
| V2-02 | VESPER 能量核心为内联 SVG + canvas 星场 | 核心造型、配色与「VESPER」字标细节 |
| V2-03 | 品牌字标沿用 Geist | 是否为 MyLife / VESPER 单独设计字标 |
| V2-04 | 我的衣橱三个分区共用 deep-space | 形象 / 穿搭分区的人物舞台是否需要中性浅色取景底 |
| V2-05 | **已解决（2026-12）**：cozy accent 调为 `#22665a`、success `#2f6b39`、energy `#a8531d`，重算后全部通过（见 4.5） | 使用约束保留：text-faint 不放在 hover / selected 底上；cozy energy 只作图标，不作正文文字 |
| V2-07 | **已解决（2026-12）**：cozy 顶栏反白规则已扩展到 `:is(.hud-header, .hud-tabbar)`，并设 `--hud-accent-soft: #462a16`（深木凹槽），重算后未选中 5.56、当前项 9.20，均通过（见 4.5） | 已关闭，后续调木纹色值时须同步重算 |
| V2-06 | 双色焦点环、`--hud-energy-edge`、`--hud-z-*` 为规划中 Token | 是否落地；落地前文档与 CSS 均不引用 |
