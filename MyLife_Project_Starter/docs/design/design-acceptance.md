# 设计一致性与验收 v2

状态：现行验收标准。适用于 P1 本机前端版及之后阶段；清单未勾选表示尚未取得证据，不代表已通过。

## 1. 原则与证据

设计与开发共用 [Design System v2](design-system.md)、[组件规范](component-spec.md)、[响应式规范](responsive-guidelines.md)、[Motion System](motion-system.md) 与[入口与模块总览规范](entry-overview-spec.md)。每条验收记录包含：提交、页面 / 组件、世界（`deep-space` / `cozy`）、视口、浏览器 / 设备、状态、预期与实际、截图或 trace、结论。

**阻断交付**：关键操作不可达；文字对比度低于门槛；焦点丢失、不可见或被遮挡；错误无法恢复；手机横向溢出；本机数据丢失或写入未确认就提示成功；入口文案暗示安全认证；缺少减少动态效果兜底；3D 场景阻塞首屏或输入。

## 2. 视觉一致性

- [ ] 外壳组件（按钮、面板、表单、弹窗、分段控件、Chip、行、图标）在两个世界中结构、尺寸、行为一致，只有颜色与圆角 Token 取值不同。
- [ ] 模块 CSS 中没有私有 HEX、字体、圆角、阴影；检查方法：在模块样式中搜索 `#[0-9a-fA-F]{3,8}`，只允许出现在 Token 定义与内容画面规则中。
- [ ] `data-world` 覆盖完整：cozy 下顶栏、面板、弹窗、Toast、底部导航都为暖色，没有漏掉的深色组件；弹层继承触发源世界。
- [ ] accent 只表示交互（焦点、选中、链接），energy 只表示主操作 / 收藏；`--module-tint` 只用于识别装饰。
- [ ] 每个任务区只有一个主操作。
- [ ] 照片、像素房间、能量核心作为内容画面保持原貌，未被滤镜或外壳色污染；正文不直接压在场景或照片上。

## 3. 对比度

- 门槛：正文与必要文字 ≥ 4.5:1；控件边框、焦点环、状态指示 ≥ 3:1。
- 两个世界的语义色对比度证据见 [Design System v2 第 4.5 节](design-system.md#45-对比度证据)（V2-05 语义色与 V2-07 cozy 移动端底部导航对比度均已于 2026-12 修复并通过重算）。计算方法：sRGB 相对亮度，`L = 0.2126R + 0.7152G + 0.0722B`（各通道先线性化），对比度 = (较亮 L + 0.05) / (较暗 L + 0.05)，用未四舍五入值判定。
- [ ] 色值改动后重算并更新表格。
- [ ] 半透明 `.hud-glass` 在最亮 / 最暗场景位置上逐张截图验证。
- [ ] 焦点环（当前为 `--hud-accent` 单色 + 主操作 `--hud-primary-ring`；双色焦点环规划中）在 deep-space 星空、cozy 夕照场景、照片、3D 画布上均可见。

旧版 v1.1 暖白 / 深色配色的对比度证据随 [Design System v1.1](archive/design-system-v1.1.md) 归档，不再适用。依据：[W3C 文字对比度](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)、[W3C 非文字对比度](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)。

## 4. 状态、键盘与辅助技术

- [ ] 组件在两个世界中展示全部适用状态：default、hover、focus-visible、pressed、selected、disabled、loading、invalid、success、readonly；「未适用」注明原因。
- [ ] Tab 顺序符合阅读顺序；分段控件、菜单、弹窗遵守各自键盘语义，无键盘陷阱。
- [ ] Dialog / Sheet 打开聚焦、背景 inert、关闭后焦点回到触发器。参照 [W3C Dialog 模式](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)。
- [ ] 焦点不被顶栏、底部导航、工具条遮挡。参照 [W3C Focus Not Obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)。
- [ ] 3D 场景中的每个可交互对象都有可键盘操作的 DOM 等价入口（如抽屉列表）。
- [ ] 图标有可读名称；字段与帮助 / 错误关联；状态变化播报一次。
- [ ] 删除有明确对象与二次确认；撤回只作用于布置步骤并有反馈。

## 5. 本机数据与状态

- [ ] 新增、编辑、删除在刷新后仍存在；写入失败（权限、空间不足）给出明确说明且保留输入。
- [ ] 两个标签页同时打开时，一方修改后另一方同步并提示，不覆盖对方数据。
- [ ] 首次无数据、筛选无结果、读取失败三种空 / 错误状态分别呈现。
- [ ] 独立版收纳记录导入：核对 → 导入 → 重复导入被拒，过程有说明。
- [ ] 图片压缩后体积与清晰度可接受；损坏或不支持格式有提示。

## 6. 响应式与内容压力

- [ ] 按响应式规范的宽度矩阵执行；底部导航、软键盘、安全区无遮挡。
- [ ] 200% 文字放大与 320 CSS px 重排无内容丢失。依据 [W3C Resize Text](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html)、[W3C Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)。
- [ ] [W3C Text Spacing](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing.html) 覆盖测试无功能丢失。
- [ ] 长名称、长说明、缺失图片、单项 / 大量数据（如 500 件衣物、1000 件物品）下可用。
- [ ] 触屏无需 hover 即可发现编辑、删除、收藏、定位、撤回。

## 7. 动效、3D 与性能

- [ ] 所有动画映射到命名模式，无引擎同属性竞争。
- [ ] 系统 reduce、站内减少、WebGL 不可用、three.js chunk 加载失败四种情况分别检查：静态兜底完整，全部操作可用。
- [ ] 入口首帧可见品牌与登录卡；3D 场景在外壳之后加载，不阻塞输入。
- [ ] 标签页隐藏或离开屏幕时渲染循环暂停；卸载后无残留循环与监听。
- [ ] [Motion System 第 6 节](motion-system.md#6-引擎与性能预算)预算逐项有构建报告或 trace。

测量方法：生产构建；记录 Chrome 版本；390px 视口、CPU 4× 降速、1.6Mbps / 750Kbps / RTT 150ms、冷缓存 3 次，取中位 LCP 与最差 CLS。资源体积取构建 gzip 报告。帧率在无降速的真实手机与桌面录制 10s trace。

## 8. 文档维护

- [ ] 相对链接有效（含归档文件）；Token 引用可解析，两个世界的 Token 成对完整。
- [ ] 断点、排版、尺寸、动效、叠层只有一个权威来源。
- [ ] 待确认事项（Design System 第 9 节）状态清楚，没有把建议写成「用户已确认」。
- [ ] 阶段完成情况按[路线图](../roadmap/development-roadmap.md)与 [Definition of Done](../roadmap/definition-of-done.md) 判断。
