# VESPER 四幕入口短片

入口用一段无声循环短片承载景观和过场，网页单独绘制唤醒及进入时的圆环微光。四幕的转场中心分别在第 114、294、474、654 帧（第一帧编号为 0）。每幕 6 秒，影片 30 fps。

## 制作与复现

在仓库根目录执行以下命令。使用 Blender 4.3（内置 NumPy）、支持 OpenMP 的 g++ 和提供 libx264 的 FFmpeg。默认同时渲染 4 帧，内存不足时可设置 `OMP_NUM_THREADS=1`。

```sh
tools/vesper-film/render.sh
cp tools/vesper-film/build/vesper-{worlds,portrait}{.mp4,-poster.jpg} apps/design-preview/public/assets/
cd apps/design-preview
npm run verify
```

- `assets/dawn.png` 和 `assets/sky.png` 是为本项目生成的两份纹理图集，分别提供神庙和瀑布、穹顶和极光。渲染与播放阶段均无需外部生成服务。
- `stage.py` 在 Blender 中建立四组相机投影的深度网格、运镜与三维导向曲线，打包到 `build/Vesper.blend`，同时导出离线渲染数据。场景适用于设定的镜头范围，背面和遮挡区域没有完整建模。重跑脚本会重新生成工程，持久修改应写回脚本。
- `light.cpp` 读取网格、相机与曲线，完成景观光照、瀑布水雾、粒子解体、轨迹、景深和泛光。Blender 工程用于检查投影和路径，最终粒子效果在这个步骤合成。竖屏先按每幕主体位置重新取景，再绘制光轨。
- `render.sh` 生成 1600 × 900 和 720 × 900 两份 H.264 影片及其首帧海报。浏览器端在唤醒后只请求当前方向的影片，单文件版内嵌两份影片和海报。

## 转场对比

`compare.html` 仅用于验收。将它复制为静态预览站的 `public/film/index.html`，并将原版放入同目录。对比页引用站点根目录下的新版影片和海报，可在 `/film/` 选择段落、慢放或暂停切换版本。原版无需在应用内常驻。

```sh
git show 44cf96e:apps/design-preview/public/assets/vesper-worlds.mp4 > public/film/original.mp4
```
