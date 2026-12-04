# MyLife

**Your Life, Your Space.**

MyLife 是一个个人生活管理 Web 应用：一台深色「光启控制台」，核心名为 **VESPER**，每个模块是一个有自己氛围的世界。

当前阶段：**P1 本机前端版**。纯前端、local-first，数据保存在本机浏览器（IndexedDB），没有后端、账号与 AI；入口的本机资料只是称呼，不是安全认证。

## 当前方向

- 第一阶段两个同级正式模块：**我的衣橱**（衣物 · 形象 · 穿搭）与**我的收纳箱**（房间 → 柜子 → 抽屉 → 物品，Three.js 像素风小屋）。
- 外壳：VESPER 入口 → 模块总览（全局搜索、快捷操作「加衣物 / 记一件」、最近活动）→ 模块；移动端底部导航。
- 视觉：共享 HUD 外壳 + 模块世界（衣橱 `deep-space` 深空、收纳箱 `cozy` 温馨暖色）。
- 3D 允许使用，但须懒加载、满足性能预算，并在减少动态效果 / WebGL 不可用时提供静态兜底。
- 后续阶段：后端与多用户（服务端验证登录、数据隔离）→ AI 能力（去背景、形象生成、试穿）→ 正式部署。

## 文档索引

| 领域 | 文档 |
| --- | --- |
| 产品 | [概述](docs/product/product-overview.md)、[功能需求](docs/product/functional-requirements.md)、[用户旅程](docs/product/user-journey.md) |
| 设计 | [设计哲学](docs/design/design-philosophy.md)、[Design System v2](docs/design/design-system.md)、[组件](docs/design/component-spec.md)、[响应式](docs/design/responsive-guidelines.md)、[Motion](docs/design/motion-system.md)、[入口与模块总览](docs/design/entry-overview-spec.md)、[验收](docs/design/design-acceptance.md)、[归档（v1）](docs/design/archive/) |
| 架构 | [系统](docs/architecture/system-architecture.md)、[前端](docs/architecture/frontend-architecture.md)、[数据模型](docs/architecture/data-model.md)、[安全](docs/architecture/security-checklist.md) |
| 计划 | [开发路线](docs/roadmap/development-roadmap.md)、[Definition of Done](docs/roadmap/definition-of-done.md) |

实现位于仓库的 [`apps/design-preview/`](../apps/design-preview/)。

## 开发原则

先做可用闭环，再扩展生活模块。共享值只在所属规范定义，组件 / 页面引用，不重复造标准。不在本机前端版中伪造认证或安全承诺；登录与 AI 需求保留在功能需求的「后续阶段」。
