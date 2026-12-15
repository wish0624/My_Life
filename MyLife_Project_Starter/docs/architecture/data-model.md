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

## 2. 我的家与收纳

```text
Home       { version: 2, revision, rooms: Room[], trash: TrashEntry[], floorPlan?: FloorPlan }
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

### 住宅 P1 户型

Home v2 新增可选的 `floorPlan`。旧记录缺省此字段，查看样板不会写入。每个存储空间保存一份图纸，`width/height` 为底图或画布单位，`scale` 为每单位的米数，未定标为 0，`ceiling` 为米制层高。可选 `photo` 复用原有图片上传、归属检查与备份嵌入。图纸坐标从左上角向右、向下增加，乘以比例映射至三维 X、Z，Y 向上。

`floorPlan.rooms` 至多 32 个单轮廓，每个有独立稳定编号、名称和 3 至 64 个角点。相邻房间可共边、不可重叠。平面与三维使用同一组点，面积以轮廓为准。其编号与库存 `rooms` 分属独立命名空间。保存时比对原始图纸，允许合并并发的库存编辑，阻止过期图纸覆盖新版本。完整恢复替换图纸，并保留旧快照。无图纸的旧版备份在替换前显示提示。

```text
FloorPlan { width, height, scale, ceiling, thickness?, photo?, rooms: Outline[], openings?: Opening[] }
Outline   { id, name, points: [x, y][] }
Opening   { id, roomId, edge, kind: 'door' | 'window', offset, width, height, sill }
```

- `thickness` 为米制墙厚，缺省 0.12 米，允许 0.06–0.50 米。层高 2–6 米。面积按墙中线围成的多边形计算。旧图纸可以没有洞口或墙厚。
- `roomId` 属于户型房间，`edge` 是按轮廓顺序从 0 开始的边序号。洞口的偏移、宽、高、窗台均以米存储，门洞的 `sill` 为 0。偏移由边起点向终点量至洞口近边。一张图最多 128 个洞口。
- `walls.ts` 按端点将共墙切分为唯一墙段，双向投影同一洞口。禁止洞口跨过墙段接点。分割墙边时更新索引与偏移，删房时把仍有效的共用洞口转给相邻房间。渲染、行走碰撞、面积和 GLB 都从图纸推导，未重复持久化。
- 移除底图只去除 `photo`。原始点、自建门窗和校准比例保持不变。GLB 不含底图和库存，但包含房间名。完整收纳 JSON 含保留的底图和库存，按原有规则做图片归属与校验和检查。

### 住宅 P5 识别与实景清单

- 图纸识别把经校准的像素转换成临时户型。排除房间或更改洞口后重新验证轮廓、共墙和开口关系。采用后成为 P1 的未保存草稿，保存仍使用同一份户型结构和版本检查。旧备份不需要迁移。
- 实景分析的帧、候选框、修改历史和跨帧分组只保存在当前分析会话中。确认归属时在内存里使用户型房间编号。清单只导出当时的房间名称，不建立库存外键，也不按同名归并。
- 导出格式为 `mylife.observations/v1`。顶层字段有 `format`、`media`、`example`、`coordinates` 和 `items`。每件已核对物品包含 `name`、可空的 `room` 与 `observations`。每次观察记录视频秒数 `seconds`（照片为 `null`）、来源 `origin`（`manual`、`confirmed` 或 `renamed`）和 `box`。框按左上角横坐标、纵坐标、宽和高排列，分别除以画面宽或高，范围为 0 至 1。
- 导出不含原始媒体、文件名、定位元数据、账号标识或未核对候选。JSON 明文可能包含私人名称，不用于恢复收纳备份。

## 4. 私人站点

| 表或绑定 | 主键或对象路径 | 数据 |
| --- | --- | --- |
| D1 `documents` | `(owner, kind)` | `revision`、`data` JSON、`updated`。类型为 `profile`、`home`、`wardrobe`、`rollback`。 |
| D1 `images` | `(owner, hash)` | `object_key`、`bytes`、`created`。按账号去重并校验引用。 |
| R2 `BUCKET` | `owner/object_key` | 私有 JPEG、WebP 或 PNG。新对象使用独立随机键。 |

`owner` 来自平台注入的站内身份。客户端只在当前会话读取邮箱。称呼不参与授权。所有文档读写按账号过滤，写入使用条件版本号。快照与收纳替换在同一批事务执行。图片先上传再写入引用，清理时保护当前记录、回收站和恢复点。详细限制与运维见[私人站点说明](../../../apps/design-preview/PRIVATE-DEPLOYMENT.md)。
