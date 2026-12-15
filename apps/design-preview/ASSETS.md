# 素材与字体来源

## VESPER 入口、流转世界与模块总览

入口的 **VESPER 纳米光弧环核心**（Mark 85 极简光学）由界面内 SVG 绘制（`src/entry/VesperEntry.tsx`），配合 Atlas 风格的 `224×224` 双轨圆形入口。点击核心后淡入参考 Atlas 比例的 430px 无模糊高光半透明登录卡（含顶部半透明快捷入口、「或」分割线、深色输入框与亮白提交按钮），背景播放本地预烘焙的四幕短片。神庙云海、峡谷瀑布、古典穹顶和极光镜湖使用内置 ImageGen 生成的两份纹理图集，在 Blender 里以深度网格和四组相机组织空间，再由离线渲染器沿三维曲线生成粒子、光迹和景深。制作脚本见 [vesper-film](../../tools/vesper-film/README.md)。

「我的家 → 房间管理」的 3D 现代暖木建筑空间（`src/storage/studioScene.ts`）使用程序化 `PMREMGenerator` 暖光影棚环境反射、Canvas PBR 橡木/胡桃木纹与角落环境光遮蔽、左侧日光窗与抽屉内部暖光 `PointLight`；**Apple 极简家具画廊**与**右侧 2 列方图抽屉检查器**配备 5 张统一 `#f6f4ef` 暖白影棚 3D 孤立家具产品图与 8 张 320×320 实物影棚方图（均由内置 ImageGen 生成并本地压缩为 WebP，存放于 `public/assets/storage-studio/`）。

模块总览的衣橱卡片从一张横向图集中取出三个模块视图，于 2026-11-18 使用内置 ImageGen 生成，转换为本地 WebP。

- [三个全息模块的图集](public/assets/module-holograms.webp)
- [横屏 1600 × 900](public/assets/vesper-worlds.mp4) · [竖屏 720 × 900](public/assets/vesper-portrait.mp4) · [横屏海报](public/assets/vesper-worlds-poster.jpg) · [竖屏海报](public/assets/vesper-portrait-poster.jpg)。均为 H.264、30 fps、24 秒，按屏幕比例选择。
- 收纳箱 Apple 影棚家具图：`public/assets/storage-studio/` 下的 [书柜](public/assets/storage-studio/furn-bookcase.webp) · [五斗柜](public/assets/storage-studio/furn-sideboard.webp) · [洞洞板](public/assets/storage-studio/furn-pegboard.webp) · [滚轮小推车](public/assets/storage-studio/furn-cart.webp) · [亚麻储物箱](public/assets/storage-studio/furn-trunk.webp)
- 收纳箱示例实物影棚图：`public/assets/storage-studio/item-*.webp`（8 张 320×320 WebP，涵盖护照、钥匙、充电器、胶片相机、编织线、固态硬盘、头戴耳机与护手霜）

<details><summary>生成提示词</summary>

**模块图集**

Create ONE ultra-wide 3:1 landscape product-render sprite sheet for a high-end sci-fi cockpit module selector. EXACT layout: three independent isolated objects in three equal square cells, no drawn cell borders. Each on an identical thin circular gunmetal instrument pedestal with a single glowing ice-cyan ring, in the center of its own cell, scaled to the same size with generous black margins. Left at x=1/6: an elegant 3D polished titanium clothes hanger floating above the pedestal, layered thin cyan holographic echoes behind it. Center at x=1/2: a smooth adult head and shoulders holographic bust viewed three-quarter angle, rendered in luminous cyan contour scan lines and transparent smoked glass above its pedestal. Right at x=5/6: a single short tailored jacket on an invisible torso, silver and cyan precision wireframe technical garment with warm amber seam highlights above its pedestal. Realistic cinematic CAD visualization, beautiful machining, strong volumetric studio depth, elegant small details, three large clean legible silhouettes. The entire background is solid pitch black #000000 with absolutely no wall, floor or horizon, no grid, no text, no icons, no letters, no watermarks, no UI or frame. Each isolated pedestal/object strictly fits inside the central 78% of its own square for use as an application asset atlas. 3072 x 1024.

</details>

## 湖畔居三维住宅

「户型设计」由墙中线生成墙段、洞口与楼板。漫游使用按当前几何计算的近似环境遮蔽和日光，以及[湖畔居的窗景](public/assets/house/view.webp)。导出的 GLB 只保留结构、房间名称与基础材质，不含窗景、用户底图或物品照片。

总览 [住宅卡片](public/assets/home-storage/room-card.webp) 使用本项目 Three.js 全景的透明背景渲染，隐藏界面与定位标签后导出为 WebP。户型设计的轮廓、尺寸与三维白模由运行时图纸数据生成。

[建模与烘焙脚本](../../tools/house/README.md)在 Blender 中按米生成住宅、家具和物件。浏览器使用 [压缩模型](public/assets/house/home.glb.gz)、[光照图](public/assets/house/light.webp)及[木纹、编织与石材细节](public/assets/house/detail.webp)。室内的几何与光照可从任意可达视角查看。[窗外湖景](public/assets/house/view.webp)是由内置 ImageGen 生成的远景纹理，仅在窗外使用。

[补充物品图集](public/assets/storage-studio/item-extras.webp)由内置 ImageGen 生成并编码为 WebP，按三行三列展示画册、手账、剪刀、镜头布、遥控器、香薰、创可贴、披肩毯和手柄。该图集仅用于原有样例缺图时的显示，不写入用户照片或备份字段。

## 住宅 P5 本机识别

- 户型示例由 `src/house/recognition/example.ts` 在浏览器画成 1260 × 950 像素底图，长边标注 10.40 米。识别器只接收栅格像素、图幅和标尺等参数，墙线、家具和房间名均未作为识别答案传入。
- [示例照片](public/assets/vision/lakehouse.webp)与 [6 秒短片](public/assets/vision/lakehouse.mp4)取自本项目「湖畔居」三维画布。用 Chromium 逐帧旋转客厅、书房、卧室的相机，FFmpeg 把 108 帧编码为 1024 × 640、18 fps 的无声 H.264 视频。示例照片取自书房，所有示例与本地选取的文件走相同的像素处理路径。
- [NanoDet 2022nov](public/assets/vision/nanodet-2022nov.onnx) 使用 [OpenCV Zoo 固定版本](https://github.com/opencv/opencv_zoo/tree/48b10fa505aeb51fbd127fc60a5c660040e823b7/models/object_detection_nanodet)的 416 × 416 ONNX 权重。[Apache 2.0 许可](public/licenses/nanodet-Apache-2.0.txt)。文件大小 3,800,954 字节，SHA-256 为 `4b82da9944b88577175ee23a459dce2e26e6e4be573def65b1055dc2d9720186`。构建中直接分发该文件，单元测试对照上游 Git LFS 指纹。未重新训练或修改权重。
- [ONNX Runtime Web 1.31.1](https://github.com/microsoft/onnxruntime/tree/v1.31.1/js/web) 随 npm 锁文件安装。[MIT 许可](public/licenses/onnxruntime-MIT.txt)与[第三方声明](public/licenses/onnxruntime-ThirdPartyNotices.txt)随附。构建时从依赖中读取同版 WebAssembly，压缩为 `/assets/vision/ort-1.31.1.wasm.gz`。仅在选择实景素材后按需加载模型和运行库。推理在单线程 Worker 内执行，不使用第三方 CDN、远端推理或付费 API。

## 资源加载与隐私

入口唤醒前不设置视频源，用户要求减少动态效果时只显示海报。`npm run build:html` 内嵌 MP4、海报、影棚图、衣橱样片、住宅 GLB、光照与材质纹理、识别模型、运行库、字体及许可声明。示例图在备份中转为数据 URL。用户选取的照片和视频只在运行时读取，不进入构建产物和验收截图。

## 摄影与字体

下载日期：2026-10-30。全部页面素材存放本地，不在运行时热链第三方图片，不使用 AI 图像生成接口。

| 文件 | 来源 / 作者 | 权利与处理 |
| --- | --- | --- |
| public/assets/jacket.webp | [Tobias Tullius / Fg15LdqpWrs](https://unsplash.com/photos/Fg15LdqpWrs) | Unsplash License；原图 CDN photo-1591047139829-d91aecb6caea；800px WebP |
| public/assets/wardrobe.webp | [Marcus Loke / xXJ6utyoSw0](https://unsplash.com/photos/xXJ6utyoSw0) | Unsplash License；原图 CDN photo-1532453288672-3a27e9be9efd；1200px WebP |
| public/assets/portrait.webp | [Dom Hill / nimElTcTNyY](https://unsplash.com/photos/woman-in-yellow-tracksuit-standing-on-basketball-court-side-nimElTcTNyY) | Unsplash License；原图 CDN photo-1515886657613-9f3515b0c78f；720px WebP |
| Hero 建筑 / 基座 / 陈列材质 | 本次探索原创 CSS | 不使用外部建筑图片；不依赖 WebGL 或 3D 模型 |
| 线性图标 / favicon | 本次探索原创 SVG | 同一笔画体系，非第三方图标拼贴 |
| Inter Variable | @fontsource-variable/inter；[Inter](https://rsms.me/inter/) | SIL Open Font License，副本 public/licenses/inter-OFL.txt |
| Geist Variable | @fontsource-variable/geist；[Geist](https://vercel.com/font) | SIL Open Font License，副本 public/licenses/geist-OFL.txt |

下载链接来自 Unsplash 官方搜索页/照片页的下载资源。图像仅调整传输尺寸与编码；页面业务参考照片不加滤镜、不调色、不去背景。Hero/模块媒体有明确 CSS 裁切，人物舞台使用 contain 保留全身。

[Unsplash License](https://unsplash.com/license) 允许下载和使用素材。此处为独立的私有/本地设计评审样张，公开照片不代表真实 MyLife 用户或品牌代言人，不构成真实用户数据。未来正式发布时应再次评审具体素材、人物使用场景和所需授权；本轮不把探索素材直接批准为正式产品资产。
