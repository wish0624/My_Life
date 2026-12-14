# MyLife · VESPER 操作与验收

日常使用选[私人站点](PRIVATE-DEPLOYMENT.md)。离线体验下载生成的 `MyLife.html`，无需服务器。离线预览的示例记录与站点账号相互独立。

## 入口与账号

首屏保留居中的 224 × 224 双轨圆环。轻触 VESPER，或聚焦后按 Enter / 空格。核心淡出后，430px 玻璃卡片随景观浮现。唤醒前只加载海报。唤醒时圆环向外释放微光，随后只播放本地短片。横屏与竖屏使用独立构图，24 秒一轮，四幕为神庙云海、峡谷瀑布、穹顶和极光镜湖。开启减少动态效果时使用静态海报，页面隐藏时暂停视频。

- **私人站点**由 ChatGPT 验证受邀身份。首次可直接继续，默认称呼为 Vesper，也可以填写 1–20 个字。再次进入显示称呼和账号。右上角「浏览设置」可改称呼、退出或切换。不同账号各有一间带四件空家具的初始书房、独立衣橱和照片空间。
- **本机和离线预览**可使用默认档案、编辑或清除称呼。更换称呼会共用本机记录，任何能打开该浏览器的人都可以访问。示例包括书房和客厅。
- Esc 从卡片回到核心。Enter 提交称呼。表单会提示空白或无效名称。弹窗支持 Tab / Shift+Tab 循环和 Esc 关闭。减少动态效果同时遵守系统偏好。

每轮第 3.8、9.8、15.8 和 21.8 秒是转场中心。可在[独立对比页](../../tools/vesper-film/README.md)按章节回看、慢放或切换原版。

[横屏光轨](docs/storage-review/flow.png) · [竖屏光轨](docs/storage-review/flow-mobile.png) · [核心](docs/storage-review/gate.png) · [账号入口](docs/storage-review/entry.png) · [手机入口](docs/storage-review/entry-mobile.png) · [账号设置](docs/storage-review/account.png) · [总览](docs/storage-review/modules.png)

## 试用收纳箱

1. 进入「我的收纳箱」，默认只展示暖木空间、日光窗和呼吸光点。点家具或光点，镜头对准家具正面，侧边展开两列物品卡片。窄屏从下方展开。切换「家具画廊」可直接打开同一件家具。WebGL 不可用时自动转到画廊。
2. 在离线预览搜索「透明数码整理盒 编织」会定位到书房的书柜。按 `/` 或 Ctrl / ⌘ + K 聚焦搜索，方向键选择，Enter 定位。调整数量，点击路径返回上级。新建子盒后，可以将它连同所有内容移到另一个房间。最多嵌套 12 层，禁止循环放置。
3. 点「新建房间」，选择 3D 或实景照片，可从空房间开始。进入「布置」，在地面或照片上放置家具，拖动家具或光点，也可输入精确坐标。3D 家具支持旋转与换色，洞洞板吸附墙面。重叠时按提示另选位置。撤回用 Ctrl / ⌘ + Z，重做用 Ctrl / ⌘ + Shift + Z。工具栏也提供相同操作。保留最近 20 步连续布置，其他数据写入、外部更新或离开模块会重置历史。
4. 打开家具后点编辑，修改造型、配色、名称及 1–6 个隔层。移除的隔层中，物品和子盒会移到保留的最后一层。切换房间模式保留内容，坐标分别保存。
5. 「放入物品」支持照片、说明、标签、数量、到期日与提醒日。清单支持房间、家具、标签、状态筛选与批量搬移、加标签、清提醒和删除。日期按设备本地日历计算，到期前 7 天和提醒日会在应用内提示。
6. 删除后可立即撤销，也可在「房间设置 → 回收站」恢复或确认永久删除。原上级已移除时，可选其他位置。至少保留一个房间。
7. 「房间设置 → 备份与恢复」导出含照片的完整收纳 JSON。恢复会替换全部收纳数据，并保留替换前的一个恢复点。文件未加密，不含衣橱。旧独立版通过「导入独立版记录」追加房间。没有导出按钮的旧版可使用[离线迁移版](../../tools/storage-migration/legacy-offline.html)或[源码补丁](../../tools/storage-migration/standalone-export.patch)，保留原浏览器和文件路径。

[3D 空间](docs/storage-review/desktop.png) · [画廊](docs/storage-review/gallery.png) · [抽屉](docs/storage-review/drawer.png) · [多层子盒](docs/storage-review/nested.png) · [实景打点](docs/storage-review/photo.png) · [批量整理](docs/storage-review/batch.png) · [恢复预览](docs/storage-review/restore.png) · [手机布置](docs/storage-review/arrange-mobile.png) · [手机定位](docs/storage-review/mobile-flow.png)

## 湖畔居三维住宅样板

在本机或演示版的收纳箱里选择「样板间」，也可以使用 `#home` 直达。正式私人账号站点保持原有收纳箱。场景基于固定尺寸样板，客厅、卧室和书房的墙体、门洞、家具均有三维几何。与同一来源下的收纳箱共用当前浏览器的记录。首次查看不会自动添加房间。

![客厅、卧室与书房的全景剖视](docs/house-review/plan.webp)

1. **看空间**　拖动转动全景，滚轮或双指缩放。点房间的白点、房间名称或底部导航进入。室内拖动环顾，点击空地可绕过障碍行走，也可用 W A S D、方向键或触屏摇杆。右下方的取景按钮复位，右上方的太阳或月亮切换照明。
2. **开抽屉**　按 `/` 或 Ctrl / ⌘ + K 搜索「护照」，切换抽屉再点红色护照模型。试着调整数量，在「编辑物品」中把它移至客厅边柜左抽屉，查看清单与模型是否同步。Esc 可逐级返回。清单和搜索在三维场景失效时仍然可用。
3. **找子盒**　搜「编织线」会拉出书柜内的数码整理盒，点击「上一级」收回。新建子盒和自建物品可以按路径定位。模型只覆盖预设样例与有对应几何的层位，同一物品的多件库存以卡片数量为准。
4. **试衣柜**　进入卧室，点底部「收纳」再选择衣柜。可先查看柜门开合。点击「启用衣柜收纳」后才会在本机增加卧室和一个三层柜，复用普通收纳箱的分层柜数据。之后可在挂衣区放入物品。已有同名卧室或回收站内仍有样板衣柜时会提示，避免覆盖旧记录。

[客厅](docs/house-review/living.webp) · [卧室](docs/house-review/bedroom.webp) · [穿门看向书房](docs/house-review/door.webp) · [书房](docs/house-review/study.webp) · [傍晚](docs/house-review/evening.webp) · [衣柜](docs/house-review/closet.webp) · [储物箱](docs/house-review/trunk.webp) · [护照定位](docs/house-review/passport.webp) · [数码整理盒](docs/house-review/cable.webp)

[手机全景](docs/house-review/mobile-plan.webp) · [手机书房](docs/house-review/mobile-study.webp) · [手机护照](docs/house-review/mobile-passport.webp) · [手机子盒](docs/house-review/mobile-cable.webp) · [横屏](docs/house-review/landscape.webp) · [模型和光照生成方法](../../tools/house/README.md)

## 其他入口

| 路由 | 行为 |
| --- | --- |
| `#arrival` | 返回核心。保留登录状态和已保存记录。 |
| `#space` | 跨模块搜索、快捷操作、最近记录。 |
| `#wardrobe`、`#wardrobe/avatar`、`#wardrobe/outfit` | 衣物、形象、穿搭。支持压缩照片、筛选收藏、编辑删除、参考照与搭配保存。兼容 `#avatar` 和 `#outfit`。 |
| `#wardrobe/new`、`#wardrobe/item/<id>` | 添加衣物或查看指定衣物。 |
| `#home` | 本机、单文件和演示站的三维住宅样板。 |
| `#storage`、`#storage/new` | 打开收纳箱或快速记录。 |
| `#storage/locate/<room>/<slot>/<item>` | 定位至房间、隔层或任意深度子盒中的物品。 |

新建和定位链接使用一次后回到模块基础路由，刷新不会重复执行。站点深链接仍受登录和访问权限约束。

[验证记录](QA.md) · [访问、同步与备份边界](PRIVATE-DEPLOYMENT.md)
