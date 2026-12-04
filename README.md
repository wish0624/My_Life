# MyLife

**Your Life, Your Space.**

个人生活管理 Web 应用，当前处于 **P1 本机前端版**：纯前端、数据保存在本机浏览器（IndexedDB），没有后端、账号与 AI。第一阶段交付两个同级模块：**我的衣橱**（衣物 / 形象 / 穿搭）与**我的收纳箱**。

## 从这里阅读

- [本机光启控制台](http://127.0.0.1:4173/design-preview/core)：VESPER 入口、模块总览（全局搜索、快捷操作、最近活动）、我的衣橱、我的收纳箱。[启动说明](apps/design-preview/README.md)
- [项目说明与当前方向](MyLife_Project_Starter/README.md)
- [产品概述](MyLife_Project_Starter/docs/product/product-overview.md)、[功能需求](MyLife_Project_Starter/docs/product/functional-requirements.md)、[用户旅程](MyLife_Project_Starter/docs/product/user-journey.md)
- [Design System v2](MyLife_Project_Starter/docs/design/design-system.md)：HUD 外壳 + 模块世界（`deep-space` / `cozy`）的 Token 与组件规则
- [组件规范](MyLife_Project_Starter/docs/design/component-spec.md)、[响应式规范](MyLife_Project_Starter/docs/design/responsive-guidelines.md)、[Motion System](MyLife_Project_Starter/docs/design/motion-system.md)
- [入口与模块总览规范](MyLife_Project_Starter/docs/design/entry-overview-spec.md)、[设计验收](MyLife_Project_Starter/docs/design/design-acceptance.md)
- [系统架构](MyLife_Project_Starter/docs/architecture/system-architecture.md)、[前端架构](MyLife_Project_Starter/docs/architecture/frontend-architecture.md)、[数据模型](MyLife_Project_Starter/docs/architecture/data-model.md)
- [开发路线](MyLife_Project_Starter/docs/roadmap/development-roadmap.md)

文档位于 `MyLife_Project_Starter/docs/`（v1 设计文档已归档到 `docs/design/archive/`），实现位于 `apps/design-preview/`。

视觉方向：深色 HUD「光启控制台」+ 各模块独立世界；3D（Three.js）允许使用，但须懒加载、满足性能预算并提供静态兜底。本机资料不是安全认证；登录、多用户与 AI 属于后续阶段。
