# 系统架构

## 私人站点

```mermaid
flowchart LR
  B[浏览器] --> G[ChatGPT Sites 访问控制]
  G --> W[MyLife Worker]
  W --> A[ASSETS 静态资源]
  W --> D[DB · D1 资料与图片索引]
  W --> R[BUCKET · R2 私有照片]
```

站点所有者通过 Sites 邀请访客，无需配置自有域名或长期运行个人服务器。网关处理登录和退出，服务端使用站内稳定身份摘要限定每次读写。客户端的称呼、路由参数、邮箱和请求体都不能选择资料所有者。**Worker 必须部署在能校验和注入身份的可信网关后面**。

React 应用通过 `src/cloud.ts` 访问同源 API。可见页面每 12 秒检查版本，回到前台和恢复联网时也会检查。服务端在写入时比较文档版本。修改冲突返回 409，客户端刷新当前记录，保留未提交的表单供核对。加载失败显示重试入口。会话变化会撤下旧账号界面。

D1 保存称呼、收纳、衣橱和最近一次替换前的收纳快照。R2 按身份分区存放图片，D1 校验归属。读取图片需要已授权的访问者。站点管理员可能接触底层资料。站点版本发布和用户数据恢复相互独立。

## 本机和单文件预览

```mermaid
flowchart LR
  B[浏览器] --> I[IndexedDB · 衣橱与收纳]
  B --> L[localStorage · 称呼与偏好]
  B <-->|BroadcastChannel| T[同源标签页]
```

`npm run build` 构建本机应用。`npm run build:html` 将媒体、代码、字体与许可放进一个 HTML 文件，使用独立的浏览器存储名称。本机称呼不承担鉴权。清除浏览器数据会丢失记录。本机记录不会在登录站点时自动上传，收纳数据可通过带照片的 JSON 显式迁移。

## 渲染和运行边界

- 站点与本机构建按需加载衣橱、我的家与 Three.js。预览 HTML 一次下载全部字节，在进入房间时才创建渲染器。
- 入口使用预烘焙 MP4，减少动态效果时显示静态海报。3D 按需渲染，WebGL 不可用时通过画廊与清单完成操作。
- 当前无需 FastAPI、PostgreSQL 或外部 AI 服务。若今后迁出 Sites，需先重新设计可信身份来源、用户标识映射、图片访问、数据迁移和密钥管理。

[数据模型](data-model.md) · [前端架构](frontend-architecture.md) · [安全清单](security-checklist.md) · [发布和访问说明](../../../apps/design-preview/PRIVATE-DEPLOYMENT.md)
