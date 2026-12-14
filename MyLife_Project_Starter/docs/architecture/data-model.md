# 数据模型

类型定义位于 `apps/design-preview/src`，服务端校验与迁移见 `server/` 和 `drizzle/`。

## 1. 我的衣橱（IndexedDB `mylife-wardrobe`）

| 模型 | 字段 | 说明 |
| --- | --- | --- |
| Garment（`garments`） | `id`、`name`、`category`、`color`、`seasons[]`、`tags[]`、`note`、`favorite`、`image`（Blob）、`thumb`（Blob）、`createdAt`、`updatedAt`、`sample?` | `category`：`top` 上装 / `bottom` 下装 / `dress` 连衣裙 / `outer` 外套 / `shoes` 鞋履 / `accessory` 配饰；`seasons` 取 春 / 夏 / 秋 / 冬 |
| Avatar（`avatars`） | `id`、`name`、`image`（Blob）、`thumb`（Blob）、`createdAt`、`sample?` | 本机版存 Blob，私人站点存当前账号的图片引用 |
| Outfit（`outfits`） | `id`、`name`、`avatarId?`、`garmentIds[]`、`createdAt`、`updatedAt` | 引用的衣物被删除时，显示时跳过缺失项 |
| Meta（`meta`，键 `meta`） | `seeded?`、`currentAvatar?`、`draft?`（衣物 id 数组） | 示例是否已放入、当前形象、穿搭草稿板 |

本机版以 `sample: true` 标记示例内容，「清除示例」按此删除。时间均为毫秒时间戳。

在线上，`wardrobe` 文档包含 `garments`、`avatars`、`outfits` 和 `meta`。`image` 与 `thumb` 使用受保护的同源图片路径。新账号不写入示例。

## 2. 我的收纳箱

```text
Home       { version: 2, revision, rooms: Room[], trash: TrashEntry[] }
Room       { id, name, kind: '3d' | 'photo', photo?, furniture: Furniture[], world }
Furniture  { id, name, kind, finish, x, z, turn, hx?, hy?, drawers: Drawer[] }
Drawer     { id, name?, items: Item[], boxes?: SubBox[] }
SubBox     { id, name, items: Item[], boxes?: SubBox[] }
Item       { id, name, note, quantity?, photo?, tags?, expiresOn?, remindOn?, updatedAt?, sample? }
TrashEntry { id, deletedAt, path, index, kind, value, roomId?, drawerId? }
```

- 房间、家具、层、子盒与物品编号跨房间唯一，已删除内容仍占用其编号。`drawerId` 可指向隔层或任意一级子盒。路径由当前结构计算，深链接用 `#storage/locate/<room>/<slot>/<item>`。
- 家具支持 `bookcase`、`sideboard`、`pegboard`、`cart`、`trunk`。`x/z` 是地面坐标，`turn` 是 0–3 个四分之一圈，`hx/hy` 是照片上的百分比坐标。两套坐标可同时保留。`world` 兼容旧独立版布局。
- 至少 1 个房间，可清空家具。每件家具 1–6 层，移除层时将其物品和子盒转入最后保留层。子盒递归最多 12 层，整盒搬移检查目标和子树高度。数量为 1–99999 的整数。日期使用本地日历 `YYYY-MM-DD`。
- 回收站按类型保存完整内容和原父级。恢复物品时按父级编号追踪已移动的盒子，原位置失效时可改选目标。恢复家具会检查空位。布置的撤回和重做仅在当前模块保留连续 20 步。

## 3. 本机保存和迁移

`localStorage` 的 `mylife.profile` 保存 `{ name, createdAt }`，`mylife.reduce` 保存动态偏好。IndexedDB `mylife-home-storage` 的 `homes` 对象仓库使用 `home` 和 `rollback` 键。单文件版的独立键名见 `src/runtime.ts`。

- `upgradeHome` 读取 v1 单柜或多家具记录，保留旧布局，确定性处理重复的旧编号。后续成功写入 v2 时只保存 `furniture`。v2 空房间不会重新生成默认柜。
- 独立版 JSON 最多 64 MiB，校验后追加房间。按来源标识或文件内容摘要防重复，内部内容重新分配编号。
- 完整备份 `mylife-home` v2 包含导出时间、文档及其 SHA-256 校验和，最多 128 MiB。图片内嵌，导入前检查结构、编号、图片解码和校验和。恢复前按预览版本检查并保留一份原文档快照。文件未加密。

## 4. 私人站点

| 表或绑定 | 主键或对象路径 | 数据 |
| --- | --- | --- |
| D1 `documents` | `(owner, kind)` | `revision`、`data` JSON、`updated`。类型为 `profile`、`home`、`wardrobe`、`rollback`。 |
| D1 `images` | `(owner, hash)` | `object_key`、`bytes`、`created`。按账号去重并校验引用。 |
| R2 `BUCKET` | `owner/object_key` | 私有 JPEG、WebP 或 PNG。新对象使用独立随机键。 |

`owner` 来自平台注入的站内身份。客户端只在当前会话读取邮箱。称呼不参与授权。所有文档读写按账号过滤，写入使用条件版本号。快照与收纳替换在同一批事务执行。图片先上传再写入引用，清理时保护当前记录、回收站和恢复点。详细限制与运维见[私人站点说明](../../../apps/design-preview/PRIVATE-DEPLOYMENT.md)。
