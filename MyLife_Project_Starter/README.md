# MyLife

**Your Life, Your Space.**

MyLife 是一个个人生活管理 Web 应用：一台深色「光启控制台」，核心名为 **VESPER**，每个模块是一个有自己氛围的世界。

现在可选择[私人站点](../apps/design-preview/PRIVATE-DEPLOYMENT.md)或[本机与单文件预览](../apps/design-preview/README.md)。私人站点由 ChatGPT Sites 控制访问，受邀者使用自己的账号。首次进入创建称呼，后续在其他设备使用同一身份读取记录。本机称呼不提供访问保护。

## 当前方向

- 入口使用双轨 VESPER 核心、本地烘焙的粒子海浪视频和玻璃卡片。总览提供搜索、快捷操作和最近记录。
- 「我的衣橱」包含衣物、形象和穿搭。「我的家」从湖畔居进入，提供[户型设计](../apps/design-preview/CORE-PREVIEW.md#户型设计)、结构漫游与 GLB 导出。房间管理保留 3D 暖木空间或实景照片、家具画廊与全屋清单。房间、家具、隔层和嵌套收纳盒共用一套记录。
- 住宅 P5 支持[本机识别户型](../apps/design-preview/CORE-PREVIEW.md#本机识别户型)与[实景分析](../apps/design-preview/CORE-PREVIEW.md#实景分析)。定标后的图纸可生成三维结构草图。照片与视频可用于核对常见物品和导出清单，暂不直接写入库存。
- 站点按需加载 3D。开启减少动态效果时镜头直接到位，WebGL 不可用时可用平面图、搜索和房间管理中的家具画廊。
- 体验和限制见[操作指南](../apps/design-preview/CORE-PREVIEW.md)与[测试记录](../apps/design-preview/QA.md)。

## 文档索引

| 领域 | 文档 |
| --- | --- |
| 产品 | [概述](docs/product/product-overview.md)、[功能需求](docs/product/functional-requirements.md)、[用户旅程](docs/product/user-journey.md) |
| 设计 | [设计哲学](docs/design/design-philosophy.md)、[Design System v2](docs/design/design-system.md)、[组件](docs/design/component-spec.md)、[响应式](docs/design/responsive-guidelines.md)、[Motion](docs/design/motion-system.md)、[入口与模块总览](docs/design/entry-overview-spec.md)、[验收](docs/design/design-acceptance.md)、[归档（v1）](docs/design/archive/) |
| 架构 | [系统](docs/architecture/system-architecture.md)、[前端](docs/architecture/frontend-architecture.md)、[数据模型](docs/architecture/data-model.md)、[安全](docs/architecture/security-checklist.md) |
| 计划 | [开发路线](docs/roadmap/development-roadmap.md)、[Definition of Done](docs/roadmap/definition-of-done.md) |

实现位于仓库的 [`apps/design-preview/`](../apps/design-preview/)。

## 开发原则

优先完成日常使用所需的操作。写入前说明资料去向，失败时保留当前表单并提供重试。历史设计稿保留在归档。AI 需求见[功能需求](docs/product/functional-requirements.md)。
