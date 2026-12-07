# 数据模型

状态：**现行（P1 本机前端版）**。第 1–3 节是当前浏览器本机模型（以 `apps/design-preview/src` 中的类型为准）；第 4 节服务端表结构属于后续「后端与多用户」阶段，正式建表前需结合 API 与权限规则评审。

## 1. 我的衣橱（IndexedDB `mylife-wardrobe`）

| 模型 | 字段 | 说明 |
| --- | --- | --- |
| Garment（`garments`） | `id`、`name`、`category`、`color`、`seasons[]`、`tags[]`、`note`、`favorite`、`image`（Blob）、`thumb`（Blob）、`createdAt`、`updatedAt`、`sample?` | `category`：`top` 上装 / `bottom` 下装 / `dress` 连衣裙 / `outer` 外套 / `shoes` 鞋履 / `accessory` 配饰；`seasons` 取 春 / 夏 / 秋 / 冬 |
| Avatar（`avatars`） | `id`、`name`、`image`（Blob）、`thumb`（Blob）、`createdAt`、`sample?` | 本机参考照片，不离开设备 |
| Outfit（`outfits`） | `id`、`name`、`avatarId?`、`garmentIds[]`、`createdAt`、`updatedAt` | 引用的衣物被删除时，显示时跳过缺失项 |
| Meta（`meta`，键 `meta`） | `seeded?`、`currentAvatar?`、`draft?`（衣物 id 数组） | 示例是否已放入、当前形象、穿搭草稿板 |

`sample: true` 标记示例内容，「清除示例」按此删除。时间均为毫秒时间戳。

## 2. 我的收纳箱（IndexedDB `mylife-home-storage`）

仓库 `homes` 中以键 `home` 保存一份完整文档，读取时通过 `normalizeHome()` 自动兼容旧版单柜结构：

```text
Home      { version: 1, revision, rooms: Room[] }
Room      { id, name, kind?: '3d' | 'photo', photo?, furniture?: Furniture[], cabinet, world }
Furniture { id, name, kind: 'bookcase' | 'sideboard' | 'pegboard' | 'cart' | 'trunk',
            finish: 'oak' | 'walnut' | 'linen' | 'sage', x, z, turn, hx?, hy?, drawers: Drawer[] }
Drawer    { id, name?, items: Item[], boxes?: SubBox[] }
SubBox    { id, name, items: Item[] }                                // 盒中套盒
Item      { id, name, note, quantity?, photo?（压缩 data URL）, sample?, updatedAt? }
```

- `revision` 每次写入 +1，用于多标签页同步与冲突判断；读改写在同一事务。
- 位置路径「我的家 › 房间 › 家具 › 隔层（› 子收纳盒）」由结构推导，不单独存储；每个隔层与子收纳盒均有独立 `id`，可被全屋搜索和 `#storage/locate/<room>/<slot>/<item>` 统一定位。
- 导入旧版独立记录：校验结构与图片格式，任一字段损坏即整份拒绝；物品按 `id` 去重，房间自动升级为多家具格式且保留原始 `world` 布局记录。
- 减少隔层数量时，被移除层中的物品与子收纳盒自动迁移到保留的最末层。

## 3. 本机资料（localStorage `mylife.profile`）

`{ name, createdAt }`。只用于入口称呼，**不是用户身份**，不参与任何权限判断。

## 4. 服务端模型（后续阶段）

> [!NOTE]
> 以下为概念模型，当前不实现。本机数据迁移到账号时，需映射到这些表并写入当前会话用户。

| 表 | 主要字段 |
| --- | --- |
| User | id、display_name、status、created_at、updated_at |
| UserCredential | id、user_id、question、answer_hash、updated_at（答案哈希与用户绑定，不保存明文） |
| ClothingItem | id、user_id、name、category、colors、style_tags、season、tags、note、favorite、brand、source_url、original_image_key、processed_image_key、processing_status、created_at、updated_at |
| Avatar | id、user_id、name、source_image_key、generated_image_key、attributes_json、status、created_at、updated_at |
| Outfit | id、user_id、avatar_id、title、garment_item_ids、result_image_key、generation_status、provider、provider_task_id、created_at、updated_at |
| Room / Cabinet / Drawer / StorageItem | 均带 user_id；结构对应第 2 节；物品照片存对象存储 key |

关键约束：

- 所有用户业务表必须有 user_id 或可追溯的用户归属。
- 所有读写按当前会话 user_id 过滤。
- 关联的 avatar、clothing item、outfit 及收纳记录必须属于同一用户。
- 删除策略需明确：软删除、级联删除和对象存储清理不能遗漏。
- 对外 API 不接受客户端指定目标 user_id 作为授权依据。
