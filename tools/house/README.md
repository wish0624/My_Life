# 湖畔居 · 三维住宅样板

这套室内样板的建模单位为米。它的地板长 8.60 m、宽 6.60 m，室内净高 2.80 m，外墙厚 0.20 m。客餐厅与书房、卧室各有一处宽 1 m 的门洞。两侧门套各占 3 cm。全景剖切靠近相机的墙体，走进房间后恢复完整墙面和天花。尺寸用于演示空间关系，未计入管线、施工公差、厨房和卫浴。

## 如何运行

Web 端直接使用仓库中的压缩模型和纹理。日常开发无需安装 Blender。进入 [design-preview](../../apps/design-preview/README.md)，启动开发服务后使用 `#storage` 或兼容链接 `#home`。自建户型由[建筑编辑器](../../apps/design-preview/CORE-PREVIEW.md#户型设计)实时生成。这里的 Blender 脚本只重建固定样板。灯光、相机与交互源码在 [src/house](../../apps/design-preview/src/house)。

## 如何重新生成

以下命令在 Linux、Blender 4.3.2、Python 3 和 NumPy、G++ 14、Embree 4、FFmpeg（带 libwebp）上验证。需要 Embree 4 的开发头文件与运行库 `libembree4.so.4`。脚本在本目录执行，输出会更新仓库中三个运行时资源。需要更换窗外景观时，单独更新 `public/assets/house/view.webp`。

```sh
cd tools/house
SIZE=2048 RAYS=256 OMP_NUM_THREADS=4 ./build.sh
```

- 头文件不在系统默认路径时可设置 `EMBREE_INCLUDE` 为包含 `embree4/` 的目录。
- `SIZE=1024 RAYS=16` 适合快速核查构图。交付用 2048² 光照图、每点 256 条半球光线。Web 端不运行离线路径追踪。
- `build/Lakehouse.blend` 保留网格、分组、材质底色、灯源与剖视相机。为了查看完整外壳，可在 Blender 的大纲视图恢复隐藏墙面和天花。最终窗景、织物、木纹、光照和开合状态使用网页的自定义着色器。通用 GLB 查看器只会读到基础几何与颜色。
- `build/Lakehouse.glb` 为未压缩的 glTF 2.0，网页使用对应的 `home.glb.gz`。构建中间文件已排除出 Git。

## 资源与数据

1. [kit.py](kit.py)、[lake.py](lake.py) 与 [belongings.py](belongings.py) 在 Blender 中生成壳体、窗台、家具、布料、植物及 20 个样例物件。脚本坐标为 x 向东、y 向上、z 向南，保存到 Blender 时转换为 Z 向上。
2. [export.py](export.py) 提取面法线、平滑法线与光照纹理坐标，并为较大平面打包带保护边的图块。[bake.cpp](bake.cpp) 使用 Embree 烘焙半球环境与一次太阳光反弹、窗外直射和室内点光源。三个分量分别写入 `light.webp` 的 RGB 通道。小曲面将相同信息保存在顶点上。
3. [grain.cpp](grain.cpp) 生成无缝木纹、织物和石材的细节图。[pack.py](pack.py) 写入带 `_BAKE`、顶点色和 `extras` 的压缩 GLB。模型中藏有物件的初始锚点与可用层位的朝向和范围，不包含任何用户信息。
4. [belongings.ts](../../apps/design-preview/src/house/belongings.ts) 将样例 ID 与收纳记录关联。已删除、已移入未建模子盒或已移出样板区域的模型不出现在原处。相同种类的多件物品只显示一个代表模型，准确数量保存在清单中。新建物品支持照片和定位，不从照片推断尺寸。
5. [plan.ts](../../apps/design-preview/src/house/plan.ts) 定义镜头、可行走区域与固定碰撞轮廓。移动家具、修改门洞或模型尺寸时，需要同步更新轮廓和镜头，并从前端运行 `npm run test:home`。

## 验收边界

P0 验证静态样板的空间感、实时交互和已有收纳记录的连接。改变收纳箱普通房间里的家具布局不会重建该样板。日光和傍晚使用同一套烘焙分量，门板、抽屉和物件移动时不重新计算全局反射或阴影。路径查询采用 10 cm 的平面采样，行走时再逐步检查碰撞。
