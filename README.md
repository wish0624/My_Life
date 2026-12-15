# MyLife

**Your Life, Your Space.**

MyLife 用 VESPER 入口连接**我的衣橱**和**我的家**。在私人站点使用自己的 ChatGPT 账号即可跨设备访问。也可以下载单文件预览在本机体验。

- [使用、构建与验证](apps/design-preview/README.md)
- [私人站点、邀请朋友与备份迁移](apps/design-preview/PRIVATE-DEPLOYMENT.md)
- [户型设计与漫游](apps/design-preview/CORE-PREVIEW.md#户型设计) · 根据实测尺寸或图纸建立户型，调整门窗，导出米制 GLB
- [户型识别与实景分析](apps/design-preview/CORE-PREVIEW.md#本机识别户型) · 校正斜拍图纸，生成可编辑的房间和门窗，核对照片或视频中的物品
- [湖畔居与建模工具](tools/house/README.md) · 「我的家」直接打开住宅样板，原收纳操作保留在「房间管理」
- [操作指南和验收截图](apps/design-preview/CORE-PREVIEW.md) · [测试记录](apps/design-preview/QA.md)

## 从这里阅读

- [项目说明与当前方向](MyLife_Project_Starter/README.md)
- [产品概述](MyLife_Project_Starter/docs/product/product-overview.md)、[功能需求](MyLife_Project_Starter/docs/product/functional-requirements.md)、[用户旅程](MyLife_Project_Starter/docs/product/user-journey.md)
- [Design System v2](MyLife_Project_Starter/docs/design/design-system.md)：HUD 外壳 + 模块世界（`deep-space` / `cozy`）的 Token 与组件规则
- [组件规范](MyLife_Project_Starter/docs/design/component-spec.md)、[响应式规范](MyLife_Project_Starter/docs/design/responsive-guidelines.md)、[Motion System](MyLife_Project_Starter/docs/design/motion-system.md)
- [入口与模块总览规范](MyLife_Project_Starter/docs/design/entry-overview-spec.md)、[设计验收](MyLife_Project_Starter/docs/design/design-acceptance.md)
- [系统架构](MyLife_Project_Starter/docs/architecture/system-architecture.md)、[前端架构](MyLife_Project_Starter/docs/architecture/frontend-architecture.md)、[数据模型](MyLife_Project_Starter/docs/architecture/data-model.md)
- [开发路线](MyLife_Project_Starter/docs/roadmap/development-roadmap.md)

文档位于 `MyLife_Project_Starter/docs/`（v1 设计文档已归档到 `docs/design/archive/`），实现位于 `apps/design-preview/`。

私人站点按账号隔离数据。离线 HTML 的称呼只用于本机展示，数据由当前浏览器保存。两个版本之间不会自动传输照片或记录。项目没有接入外部 AI 生成服务。
