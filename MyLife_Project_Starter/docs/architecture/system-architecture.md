# 系统架构

## 1. 当前阶段：本机前端版（P1）

```mermaid
flowchart LR
  B["浏览器：React + Vite 单页应用"] --> I["IndexedDB：mylife-wardrobe / mylife-home-storage"]
  B --> L["localStorage：mylife.profile"]
  B <-->|"BroadcastChannel"| T["同一浏览器的其他标签页"]
```

- 只有静态前端，没有后端、账号与网络 API；所有数据（含照片 Blob）只存在当前浏览器，不跨设备。
- 本机资料只是称呼，**不提供任何安全保护**：同一浏览器的任何人都能进入并看到数据；清除浏览器数据会丢失记录。
- 不接入 AI 与第三方服务，照片不离开设备。
- 前端细节见[前端架构](frontend-architecture.md)，本机数据结构见[数据模型](data-model.md)。

## 2. 后续阶段：目标结构（P2 起）

- Web 前端：React + TypeScript，负责页面、交互和体验。
- API 后端：Python + FastAPI，负责身份验证、业务逻辑、数据权限和 AI 服务调用。
- 数据库：PostgreSQL，保存用户、衣物、形象、穿搭、收纳记录和生成任务元数据。
- 对象存储：腾讯云 COS 或兼容 S3 的服务，保存原图、处理图和生成结果。
- AI Provider Adapter：统一封装背景移除、图像识别、虚拟形象生成和虚拟试穿 API。

### 关键原则

1. 浏览器不直接持有 AI 服务密钥。
2. 图片先上传到受控存储，再由后端按权限处理。
3. 耗时 AI 生成使用异步任务与状态查询，不阻塞普通 API 请求。
4. 模块之间通过明确 API 和数据模型交互。
5. 业务数据与大文件分离：数据库存元数据和对象存储 key。
6. 所有用户资源访问均校验归属。
7. 本机数据迁移到账号须经用户明确确认，只写入当前会话用户。

### 建议技术栈

- Backend：Python、FastAPI、Pydantic、SQLAlchemy。
- Database：PostgreSQL。
- Storage：腾讯云 COS / S3-compatible object storage。
- Deployment：Docker Compose 起步，HTTPS 反向代理。
- AI：先通过 API 验证产品体验，再评估自部署模型。

## 3. 3D 与暂缓引入

three.js 已用于收纳箱小屋场景，约束为：只在对应模块 chunk 懒加载、满足 [Motion System](../design/motion-system.md) 性能预算、减少动态效果或 WebGL 不可用时提供静态兜底。仍暂缓：实时 3D 人体、微服务集群、复杂消息队列，等实际需求明确后再决定。
