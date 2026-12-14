# Motion System v2

状态：现行执行基线（具体节奏以实现评审为准）。本文独占动画 Token、模式、3D 场景预算与降级规则；[组件规范](component-spec.md)不另定时长。动效服务于状态与方向：入口与世界场景可以有表现力，任务界面保持克制。

## 1. Token

| Token | 值 | 用途 | 实现 |
| --- | --- | --- | --- |
| `--hud-fast` | 200ms | 颜色、边框、按下、小控件状态 | 已有（`hud.css`） |
| `--hud-panel` | 350ms | 面板、Sheet、弹窗进入；屏幕切换 | 已有 |
| `--hud-ease` | `cubic-bezier(.2,.7,.2,1)` | 默认曲线（进入、状态） | 已有 |
| `--hud-instant` | 0ms | 减少动态效果时的位置 / 尺寸变化 | 规划中 |
| `--hud-reveal` | 600ms | 区块进入、搜索定位高亮 | 规划中 |
| `--hud-ignite` | ≤ 1200ms | 入口点火总时长（含延迟） | 规划中 |
| `--hud-stagger` | 60ms | 相邻元素依次进入，最多 5 组，最大延迟 240ms | 规划中 |
| `--hud-ease-exit` | `cubic-bezier(.4,0,1,1)` | 退出 | 规划中 |
| `--hud-distance-enter` | 16px | 进入位移 | 规划中 |
| `--hud-press-scale` | 0.98 | 按钮按下 | 规划中 |
| `--hud-tilt-max` | 3deg | 模块卡媒体倾斜上限 | 规划中 |

「规划中」的值是设计目标，实现时作为 Token 加入 `hud.css` 后再引用；在此之前组件中的对应数值须与本表一致。

时间以 ms 记录；JS 动画库统一从同一配置换算为秒与曲线数组，不维护「差不多」的第二套值。默认 tween，不默认弹簧与过冲。

## 2. 命名模式

| 模式 | 场景 / 触发 | 动画 | 重播 |
| --- | --- | --- | --- |
| `motion.state` | hover、选中、错误 | fast，只变颜色 / 边框 | 状态变化即响应 |
| `motion.press` | 按钮按下 | fast，scale 到 press-scale，松开回 1 | 每次激活 |
| `motion.card` | 总览模块卡 hover / focus | panel；媒体层取景框展开、轻微抬升，最多 tilt-max；键盘只抬升不倾斜 | 可重复 |
| `motion.panel` | Dialog / Sheet 打开 | panel + ease；Sheet 从自身边缘进入；退出 fast + exit | 每次打开 |
| `motion.screen` | 入口 → 总览 → 模块切换 | panel，淡变 + distance-enter 位移；不做全屏滑动 | 每次切屏 |
| `motion.ignite` | 入口点「进入」 | VESPER 核心提亮、外环展开、导线点亮，再进入 `motion.screen`；总长 ≤ ignite | 每次进入 |
| `motion.reveal` | 区块进入视口 | reveal，opacity 0→1 + distance-enter | 每次访问一次 |
| `motion.locate` | 搜索结果定位到收纳物品 / 衣物 | 相机或滚动移到目标，抽屉打开，目标高亮 reveal 后保持静态标记 | 每次定位 |
| `motion.image` | 图片就绪 | fast 交叉淡变，容器尺寸固定 | 新图一次 |
| `motion.progress` | 有真实进度（如图片压缩批量） | fast + linear，scaleX | 只响应真实值 |

- 主要入口（登录卡、「进入」、搜索框、模块卡）首帧可读可点，不等动画或 3D 完成；动画无法初始化时内容仍可见，不能默认 `opacity: 0`。
- stagger 只用于 ≤ 5 组；列表项（衣物卡、物品行）不逐个延迟。
- 倾斜只作用于卡片媒体层，命中框与文字固定；pointerleave / blur 立即回正。

## 3. 中断与生命周期

- 最新意图优先：快速切换时从当前值过渡到新目标，不排队播放旧动画。
- 路由、焦点、数据保存立即生效，不等动画结束；不把焦点留在即将卸载的节点上。
- 动画、监听、observer、three.js 渲染循环在卸载时清理；标签页隐藏或画布离屏时暂停。StrictMode 重挂载不产生两份循环。
- 滚动保持原生，不劫持滚轮 / 触摸；指针采样合并进 `requestAnimationFrame`，不在每个 pointermove 写 React state。

## 4. 世界背景与 3D 场景

### 4.1 世界背景（`WorldBackdrop`）

入口、总览与各模块共用 `system/WorldBackdrop.tsx`：`--world-sky` / `--world-nebula` CSS 渐变 + 一张 2D canvas（深空星场 / 暖色浮尘），不依赖 three.js。VESPER 核心为内联 SVG（`entry/VesperEntry.tsx` 的 `ArcReactor`），无位图。

| `activity` | 使用屏幕 | 渲染 |
| --- | --- | --- |
| `live` | 入口 `#arrival` | 全帧率（rAF） |
| `calm` | 模块总览 `#space` | 约 20fps |
| `still` | 模块工作区（衣橱、收纳箱） | 只绘制一帧；星云 CSS 漂移同时停止 |

减少动态效果（系统或站内）或标签页隐藏时停止渲染循环，只保留静态一帧。

### 4.2 3D 场景（我的家）

湖畔居和自建户型支持旋转与漫游。自建户型仅在用户操纵摇杆、键盘或视角时移动。切换漫游房间会直接定位，失焦或页面不可见时停止移动，结束操作后恢复静态画质。

| 项目 | 规则 |
| --- | --- |
| 加载 | three.js 由 `vite.config.ts` 的 `build.rollupOptions.output.manualChunks` 拆为独立 `three` chunk，只随收纳箱模块按需下载；外壳与工具条先渲染，场景就绪后淡入 |
| 首帧 | 场景未就绪时显示同尺寸的静态占位（世界背景 + 加载说明），不跳版 |
| 渲染 | 静止场景按需渲染（交互、动画时才出帧）；DPR 上限桌面 2、移动 1.5 |
| 降级顺序 | 粒子 → 后期效果 → 实时阴影 → 渲染分辨率 → 静态画面 |
| 减少动态效果 | 不运行持续动画（粒子、相机漂移）；收纳箱仍可交互，但相机切换与抽屉开合直接到位 |
| 失败 | WebGL 不可用 / 上下文丢失 / chunk 加载失败：显示静态画面 + 说明，全部操作走 DOM 列表入口 |
| 交互 | 场景内可点对象都有 DOM 等价入口；拖拽 / 旋转同时提供按钮（如「转柜子」） |

## 5. 减少动态效果、触屏与降级

减少模式 = 系统 `prefers-reduced-motion: reduce` 或站内「浏览设置 → 减少动态效果」（站内不能覆盖系统的减少设置）。

| 效果 | 桌面常规 | 触屏 / 移动 | 减少动态效果 / 资源不可用 |
| --- | --- | --- | --- |
| 点火、屏幕切换 | 按模式 | 按模式，位移 ≤ distance-enter | 直接切换或 ≤ fast 淡变 |
| 卡片倾斜 / 视差 | 精确指针 + hover 才开启 | 关闭 | 关闭 |
| 世界背景 / 3D 场景 | 按 4.1 `activity` / 实时 | 同左（3D 按降级顺序） | 静态一帧 |
| 弹窗 / Sheet | 按模式 | 按模式 | 无位移，直接呈现 |
| Spinner / Skeleton | 有限动画，> 5s 改静态「处理中」 | 同左 | 静态标记 + 文字 |

- 不制造快速明暗闪烁（每秒 > 3 次）。持续动画（粒子、核心脉动）必须可通过减少动态效果关闭。
- 降级不隐藏任务进度、错误或交互反馈。

## 6. 引擎与性能预算

- 主路由（`/design-preview/core`）动效用 **CSS** + canvas，不加载 `motion`；`motion` 只用于懒加载的归档 A/B 探索稿 `App`。**three.js** 负责住宅、户型与收纳场景。GSAP 仅在复杂时间轴确有需要时按页懒加载。同一元素同一属性只能由一个引擎控制。
- DOM 动画只用 transform / opacity；不逐帧插值大范围 blur、box-shadow、backdrop-filter；不动画 top / left / width / height。
- will-change 只在动画期间设置。

以下为 P1 验收预算（执行基线，**尚未实测**）：

| 项目 | 预算 |
| --- | --- |
| 初始 JS（不含懒加载 chunk） | ≤ 250 KiB gzip；不含 `motion`、three.js 与模块代码 |
| 模块 chunk | 我的衣橱、我的家各自 `React.lazy` 独立分包，进入模块时加载 |
| `three` chunk | `manualChunks` 独立分包，≤ 250 KiB gzip；只随三维场景加载，版本不变可长期缓存 |
| 世界背景帧率 | 入口 live 全帧率；总览 calm ≈ 20fps；模块工作区 still 单帧 |
| 初始 CSS | ≤ 50 KiB gzip |
| 首屏字体 | ≤ 200 KiB 实际传输 |
| 单个场景纹理与模型 | ≤ 1.5 MiB；移动端使用低分辨率版本 |
| 入口 LCP / CLS | ≤ 2.5s / ≤ 0.1（LCP 元素为品牌字标或 SVG 核心，不是画布） |
| 关键输入反馈 | ≤ 200ms |
| 帧率 | 桌面 60fps；中端手机场景 ≥ 30fps，10s trace 帧时长 p95 ≤ 33ms，DOM 动画 p95 ≤ 20ms |
| 主线程 | 动画与场景不产生 > 50ms 的自身长任务；图片压缩放入 Worker 或分片 |

超预算时提交 trace 与整改方案；不以「看起来流畅」替代测量。测量方法见[设计验收](design-acceptance.md)。可访问性参考：[Motion 官方可访问性指南](https://motion.dev/docs/react-accessibility)。
