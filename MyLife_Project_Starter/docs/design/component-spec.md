# 核心组件规范 v2

状态：现行执行基线。Token 与共享类只引用 [Design System v2](design-system.md)，设备规则引用[响应式规范](responsive-guidelines.md)，动画引用 [Motion System](motion-system.md)。本文定义结构与状态；组件在 `deep-space` 与 `cozy` 两个世界中结构、尺寸、行为完全相同，只有颜色与圆角（世界 Token `--hud-radius` / `--hud-radius-field`）随世界变化。

简写：色名省略 `--hud-` 前缀（如 accent → `--hud-accent`）；`motion.*` 是 Motion 文档的模式名。

## 1. 全组件交互契约

- 普通操作用 `button`，导航用 `a`；不把 `div` 加点击事件当控件。纯图标控件必须有可读名称。
- 命中区 ≥ `--hud-target`（44px）；hover 仅在 `(hover: hover) and (pointer: fine)` 开启；所有功能都有点击 / 键盘等价入口，关键操作不只在 hover 时出现。
- 焦点环使用 Design System 的双色焦点环，不被 overflow 裁切，不被选中 / 错误覆盖。
- 样式优先级：disabled > loading > invalid > selected > pressed > hover > default。
- disabled 不响应激活；原因显示在附近正文，不只放 Tooltip。loading 保留尺寸、焦点与可理解标签，`aria-busy` 防重复提交；未知进度不伪造百分比。
- 表单错误用 `aria-invalid` + `aria-describedby`；成功不只靠变色。
- 操作失败保留输入与已选图片，提供重试 / 修改入口；本机写入未确认（IndexedDB 事务未完成）前不显示「已保存」。
- 没有实现的状态标「未适用 + 原因」，不删验收项。每个组件在两个世界各验收一次。

## 2. Button（`.hud-btn`）

| 尺寸 | 最小高度 | 内边距 | 用途 |
| --- | --- | --- | --- |
| `--sm` | 36px（命中区补足 44px） | 6px 12px | 场景工具条、行内操作 |
| 默认 | 44px | 8px 16px | 表单、弹窗、面板 |
| `--icon` | 44 × 44px | — | 图标按钮，移动端不缩小 |

| 变体 | 外观 | 规则 |
| --- | --- | --- |
| `--primary` | energy 渐变 + energy-fg，右下 `--hud-notch` 切角；焦点环 `--hud-primary-ring`（cozy 边线 `--hud-energy-edge` 规划中） | 每个任务区只有一个；用于保存、进入、点火 |
| `--secondary` | selected 底 + line-control 边；hover / 按下为 accent 边与文字 | 次要操作、快捷操作 |
| `--ghost` | 透明；hover 为 hover 底 + accent 文字 | 工具条、取消 |
| `--danger` | danger 文字；hover 为危险浅底 | 删除等破坏操作，必须二次确认 |

- 按下使用 `motion.press`；链接不缩放。loading 时左侧预留状态标记位，文字改为「正在保存…」，失败后恢复可操作。
- 成功结果由面板 / Toast 说明，按钮恢复常态。

## 3. Field：Input、Textarea、Select（`.hud-form`）

| 部位 | 规格 |
| --- | --- |
| Label | label 字号；必填有文字说明 |
| Input / Select | 最小高度 44px；左右 12px；`--hud-radius-field`；field 底 + line-control 边 |
| 输入文字 | body；placeholder 用 text-muted，不替代 Label |
| Textarea | 最小 3 行，可竖向伸展；显示字数上限（如物品说明 400 字） |
| 帮助 / 错误 | caption；预留一行位置，避免跳版 |

| 状态 | 行为 |
| --- | --- |
| hover / focus | 边框加强 / 双色焦点环 |
| readonly / disabled | 可复制 / 不可操作，Label 保持可读 |
| invalid | danger 边框 + 文字错误；首次 blur 或提交后才校验 |
| submit failure | 保留全部字段，聚焦首个错误；本机存储错误（如空间不足）给出明确说明 |
| submit success | 明确提示「已存本机」，不无提示清空 |

- 搜索框：`type="search"`，输入法组合（`isComposing`）期间不触发搜索；Esc 清空。
- Select 优先原生；需要搜索时才用 Combobox（方向键、Enter、Esc 完整支持）。

## 4. 分段控件、Chip、选择控件

- `.hud-seg`：高度 44px；选中为 accent 下划线 + `aria-pressed` 或 `aria-current="page"`；选中不换字重，避免位移。用于衣橱分区（衣物 / 形象 / 穿搭）、筛选、收纳箱「建造 / 找物」模式。
- `.hud-chip`：小标签，状态必须有文字；`--signal` 用于定位 / 示例提示。
- Checkbox / Radio / Switch 用原生语义，可视标签与控件等价点击，命中区 ≥ 44px；Space / 方向键行为遵循原生。

## 5. 面板、卡片与媒体

| 组件 | 结构 | 规格 |
| --- | --- | --- |
| `.hud-panel` | 内容面板 + 顶部 `--module-tint` 刻度线 | 内边距桌面 24px、移动 16px |
| 模块卡 | 媒体（世界预览）+ 标题 + 分区说明 | 媒体 16:10；悬停 / 聚焦显示取景框，触屏点一次进入 |
| 衣物卡 | 完整衣物图 + 名称 + 收藏 | 图片 1:1、contain；标题最多两行；收藏为独立按钮 |
| 形象 / 穿搭卡 | 人物或组合预览 + 名称 | 图片 3:4、contain，不裁掉头脚 |
| `.hud-row` | 列表行：缩略图 + 名称 + 位置 / 说明 + 操作 | 最小高度 44px；用于抽屉物品、搜索结果、最近活动 |
| 头像 | 本机资料名字首字徽标（当前本机资料不含图片） | 32 / 40 / 64px |

- 卡片的主入口与「收藏 / 更多」等操作是同级可聚焦元素，不在链接里嵌套按钮。
- 图片加载前保留宽高比，懒加载（`loading="lazy"`）；失败显示等比例占位「图片暂不可用」。
- 名称缺失显示「未命名衣物 / 物品 / 穿搭」。

## 6. 图片上传（本机）

- 上传区：虚线 line-control 边、按钮可键盘打开文件选择，拖放只是补充；移动端可直接调用相机 / 相册。
- 本阶段图片**只在本机处理**：读取 → 校验类型（JPEG / PNG / WebP / HEIC 视浏览器支持）→ 压缩（长边与质量上限由前端架构统一配置）→ 存入 IndexedDB。不上传服务器。
- 状态：选择后显示预览；压缩中显示「正在处理图片」；失败说明原因（格式不支持、文件损坏、存储空间不足）并保留其他表单内容；完成后可替换 / 移除。
- 形象参考照旁常显保存位置。本机记录仅在浏览器保存，私人站点在选图前说明将自动压缩并同步到当前账号。若未来接入 AI，须另行告知用途和处理方。

## 7. Dialog、Sheet、Menu、Tooltip

| 组件 | 规格 |
| --- | --- |
| `.dialog` | 默认最大宽 560px，确认型 400px，预览型 960px；surface-raised；继承触发源 `data-world` |
| Sheet | 桌面侧栏最大宽 400px；移动全宽，从底部进入；长表单、全屏搜索、物品选择用 Sheet |
| Menu / Popover | 宽 240–320px；项高 ≥ 44px |
| Tooltip | 最大宽 240px；只放补充说明，不放必需信息或按钮 |

- Dialog / Sheet：有可访问标题；打开时焦点进入，危险确认默认落在「取消」；Tab 不越出；Esc 关闭；关闭后焦点回到触发器。背景 inert 并锁滚动。
- 有未保存输入的编辑弹窗：点遮罩不关闭，Esc / 关闭先就地询问是否放弃，不叠第二个弹窗。
- 删除采用就地二次确认（按钮变为「确认删除」）或确认型 Dialog，说明删除对象。

## 8. 反馈：Toast、骨架、空与错误

| 组件 | 规则 |
| --- | --- |
| 状态行 / Toast | 「已存本机」「已撤回上一步布置」等轻反馈 `aria-live="polite"`；错误不自动消失；移动端位于底部导航之上 |
| Skeleton | 尺寸与最终内容一致；容器 `aria-busy`；减少动态效果时静态 |
| 空状态 | 区分：首次无数据（创建入口）、筛选无结果（清除筛选）、读取失败（重试）；不共用一张「暂无数据」 |
| 错误面板 | 说明原因 + 一个明确后续操作；图片失败与整列表失败分开 |

加载超过 10s 显示「耗时较长」。多标签页同步时用状态行提示，不打断当前编辑。

## 9. 3D 场景容器

- 3D 画布放在 `.hud-stage` 内，`aria-hidden` 或提供简短描述；场景中的每个可交互对象（如抽屉）都有 DOM 按钮 / 列表等价入口并可键盘操作。
- three.js 位于独立 `three` chunk，随收纳箱懒加载；加载中显示同尺寸占位 + 加载说明；WebGL 不可用或加载失败显示静态画面与说明，操作改走列表入口。
- 建造模式工具条使用 `.hud-glass` + `.hud-btn--sm`；撤回按钮在无可撤回步骤时 disabled。

## 10. 未来：AI 生成任务面板（展示契约）

后续接入 AI（背景移除、形象生成、试穿）时使用；P1 不实现。状态映射：idle（条件不足，按钮禁用并说明）→ submitting → queued → running（只显示真实进度）→ succeeded（预览，用户确认后才保存）/ failed（原因 + 重试代价）/ cancelled（仅服务端确认后显示）。查询失败不等于任务失败，不自动重复提交；结果图片加载失败与生成失败分开报错。
