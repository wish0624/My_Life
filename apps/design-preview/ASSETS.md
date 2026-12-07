# 素材与字体来源

## VESPER 入口、流转世界与模块总览

入口的 **VESPER 纳米光弧环核心**（Mark 85 极简光学）由界面内 SVG 绘制（`src/entry/VesperEntry.tsx`），配合 Atlas 风格的 `224×224` 双轨圆形入口。点击核心后淡入 430px 无模糊高光半透明登录卡，背景播放本地预烘焙的无缝循环写实世界视频（`public/assets/vesper-worlds.mp4`，1280×720 / 30fps / 24s / H.264，静态首帧 `public/assets/vesper-worlds-poster.jpg` 供减少动态效果时回退），串联云海崖顶神殿、高山峡谷瀑布、古典万神殿穹顶与极光冰川镜湖 4 个写实人文与自然场景及高斯粒子+透视线框转场。

「我的收纳箱」3D 现代暖木工作室（`src/storage/studioScene.ts`）使用程序化 Canvas PBR 木纹、洞洞板孔阵、编织地毯纹理与实时阴影，不依赖外部像素贴图。

模块总览的衣橱卡片从一张横向图集中取出三个模块视图，于 2026-11-18 使用内置 ImageGen 生成，转换为本地 WebP。

- [三个全息模块的图集](public/assets/module-holograms.webp)
- [VESPER 写实世界循环视频](public/assets/vesper-worlds.mp4) · [静态海报帧](public/assets/vesper-worlds-poster.jpg)

<details><summary>生成提示词</summary>

**模块图集**

Create ONE ultra-wide 3:1 landscape product-render sprite sheet for a high-end sci-fi cockpit module selector. EXACT layout: three independent isolated objects in three equal square cells, no drawn cell borders. Each on an identical thin circular gunmetal instrument pedestal with a single glowing ice-cyan ring, in the center of its own cell, scaled to the same size with generous black margins. Left at x=1/6: an elegant 3D polished titanium clothes hanger floating above the pedestal, layered thin cyan holographic echoes behind it. Center at x=1/2: a smooth adult head and shoulders holographic bust viewed three-quarter angle, rendered in luminous cyan contour scan lines and transparent smoked glass above its pedestal. Right at x=5/6: a single short tailored jacket on an invisible torso, silver and cyan precision wireframe technical garment with warm amber seam highlights above its pedestal. Realistic cinematic CAD visualization, beautiful machining, strong volumetric studio depth, elegant small details, three large clean legible silhouettes. The entire background is solid pitch black #000000 with absolutely no wall, floor or horizon, no grid, no text, no icons, no letters, no watermarks, no UI or frame. Each isolated pedestal/object strictly fits inside the central 78% of its own square for use as an application asset atlas. 3072 x 1024.

</details>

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
